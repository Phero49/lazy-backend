package devserver

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	projectIO "lazy-backend/services"
)

var PORT = 8003
var server *http.Server // Keep a reference so we can shut it down
var route = http.NewServeMux()

type PluginRuntimeService struct{}

var RunningPlugins = make([]struct {
	Name string
	Port string
}, 0)

func GetDevServerPort() int {

	return PORT
}
func portIsAvailable(port string) error {
	ln, err := net.Listen("tcp", port)
	if err != nil {
		return err
	}
	ln.Close()
	return nil
}

func StartDevServer() {
	Register(route)
	route.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		fmt.Fprintf(w, "Dev server running on port %d", PORT)
	})

	getPort := func() (string, error) {
		portStr := fmt.Sprintf(":%d", PORT)
		if err := portIsAvailable(portStr); err == nil {
			return portStr, nil
		}

		for i := 1; i <= 100; i++ {
			tryPort := PORT + i
			tryPortStr := fmt.Sprintf(":%d", tryPort)
			if err := portIsAvailable(tryPortStr); err == nil {
				PORT = tryPort
				fmt.Printf("Port %d was taken, using %d instead\n", PORT-i, tryPort)
				return tryPortStr, nil
			}
		}

		return "", fmt.Errorf("failed to find available port after 100 attempts (starting from %d)", PORT)
	}

	finalPort, err := getPort()
	if err != nil {
		fmt.Printf("Error: %v\n", err)
		return
	}

	fmt.Printf("Starting dev server on http://localhost%s\n", finalPort)

	// Create the server with proper configuration
	server = &http.Server{
		Addr:         finalPort,
		Handler:      route,
		ReadTimeout:  5 * time.Second,
		WriteTimeout: 10 * time.Second,
		IdleTimeout:  15 * time.Second,
	}

	// Handle graceful shutdown on Ctrl+C
	go handleShutdownSignal()

	// Start the server
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		fmt.Printf("Server error: %v\n", err)
	}
}

// shutdownServer gracefully stops the server
func ShutdownServer() {
	fmt.Println("\nShutting down server gracefully...")
	if server == nil {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := server.Shutdown(ctx); err != nil {
		fmt.Printf("Error during shutdown: %v\n", err)
	} else {
		fmt.Println(" dev Server stopped successfully")
	}
}

// handleShutdownSignal listens for Ctrl+C or system signals
func handleShutdownSignal() {
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	<-sigChan // Wait for signal
	ShutdownServer()
}

const registrationTimeout = 30 * time.Second

// PluginRegistration is the JSON body plugins POST to /register-plugin
type PluginRegistration struct {
	Name string `json:"name"`
	Port string `json:"port"`
}

// RunningPlugin tracks a started plugin's process and metadata
type RunningPlugin struct {
	Name   string
	Port   string
	Cmd    *exec.Cmd
	Cancel context.CancelFunc
}

var (
	runningPlugins  = make(map[string]*RunningPlugin)
	startingPlugins = make(map[string]bool)
	pluginsMu       sync.RWMutex
	emitEvent       func(string, any)
)

// SetEventEmitter connects plugin lifecycle events to the Wails application.
func SetEventEmitter(emit func(string, any)) {
	emitEvent = emit
}

// Register adds the /register-plugin endpoint to the existing route mux.
// Call this once during init or before StartDevServer.
func Register(route *http.ServeMux) {
	route.HandleFunc("/register-plugin", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var reg PluginRegistration
		if err := json.NewDecoder(r.Body).Decode(&reg); err != nil {
			http.Error(w, "invalid JSON body", http.StatusBadRequest)
			return
		}
		defer r.Body.Close()

		if reg.Name == "" || reg.Port == "" {
			http.Error(w, "name and port are required", http.StatusBadRequest)
			return
		}

		pluginsMu.Lock()
		rp, exists := runningPlugins[reg.Name]
		if exists {
			rp.Port = reg.Port
		}
		pluginsMu.Unlock()

		if exists {
			plugin, err := (&projectIO.PluginService{}).GetPlugin(reg.Name)
			if err != nil {
				http.Error(w, fmt.Sprintf("failed to load plugin manifest: %v", err), http.StatusInternalServerError)
				return
			}
			emitWailsEvent("pluginRegistered", map[string]any{
				"name":   reg.Name,
				"port":   reg.Port,
				"plugin": plugin.Manifest,
			})
		}

		w.WriteHeader(http.StatusOK)
		fmt.Fprint(w, "registered")
		fmt.Printf("[devserver] Plugin '%s' registered on port %s\n", reg.Name, reg.Port)
	})
}

// StartProjectDependencies launches all active plugins for a project,
// waits for each to register within the timeout, and emits Wails events.
func (*PluginRuntimeService) StartProjectDependencies(project string) {
	activePlugins, err := (&projectIO.PluginService{}).GetActivePlugins(project)
	if err != nil {
		emitPluginError("", fmt.Sprintf("failed to load active plugins: %v", err))
		return
	}

	if len(activePlugins) == 0 {
		fmt.Printf("[devserver] No active plugins for project '%s'\n", project)
		return
	}

	var wg sync.WaitGroup
	for _, plugin := range activePlugins {
		wg.Add(1)
		go func(p projectIO.PluginItem) {
			defer wg.Done()
			startPlugin(p)
		}(plugin)
	}
	wg.Wait()
}

// StartPlugin launches one plugin that is active in the specified project.
func (*PluginRuntimeService) StartPlugin(project, pluginName string) error {
	if project == "" {
		return fmt.Errorf("project name cannot be empty")
	}
	if pluginName == "" {
		return fmt.Errorf("plugin name cannot be empty")
	}

	activePlugins, err := (&projectIO.PluginService{}).GetActivePlugins(project)
	if err != nil {
		return fmt.Errorf("failed to load active plugins: %w", err)
	}
	for _, plugin := range activePlugins {
		if plugin.Name == pluginName {
			return startPlugin(plugin)
		}
	}
	return fmt.Errorf("plugin %q is not active in project %q", pluginName, project)
}

// StopPlugin stops one running plugin process.
func (*PluginRuntimeService) StopPlugin(pluginName string) error {
	if pluginName == "" {
		return fmt.Errorf("plugin name cannot be empty")
	}

	pluginsMu.Lock()
	if startingPlugins[pluginName] {
		pluginsMu.Unlock()
		return fmt.Errorf("plugin %q is still starting", pluginName)
	}
	running, exists := runningPlugins[pluginName]
	if exists {
		delete(runningPlugins, pluginName)
	}
	pluginsMu.Unlock()

	if !exists {
		return fmt.Errorf("plugin %q is not running", pluginName)
	}

	running.Cancel()
	emitWailsEvent("plugin:stopped", pluginName)
	fmt.Printf("[devserver] Stopped plugin '%s'\n", pluginName)
	return nil
}

func startPlugin(plugin projectIO.PluginItem) error {
	if plugin.Path == "" {
		err := fmt.Errorf("plugin has no path")
		emitPluginError(plugin.Name, err.Error())
		return err
	}

	startCmd := plugin.Run
	detail, err := (&projectIO.PluginService{}).GetPlugin(plugin.Name)
	if err != nil {
		startErr := fmt.Errorf("failed to load plugin manifest: %w", err)
		emitPluginError(plugin.Name, startErr.Error())
		return startErr
	}
	if detail.Manifest.Run != "" {
		startCmd = detail.Manifest.Run
	}

	if startCmd == "" {
		err := fmt.Errorf("plugin has no start command in manifest")
		emitPluginError(plugin.Name, err.Error())
		return err
	}

	pluginsMu.Lock()
	if _, exists := runningPlugins[plugin.Name]; exists || startingPlugins[plugin.Name] {
		pluginsMu.Unlock()
		return fmt.Errorf("plugin %q is already running or starting", plugin.Name)
	}
	startingPlugins[plugin.Name] = true
	pluginsMu.Unlock()
	defer func() {
		pluginsMu.Lock()
		delete(startingPlugins, plugin.Name)
		pluginsMu.Unlock()
	}()

	ctx, cancel := context.WithCancel(context.Background())
	running := &RunningPlugin{
		Name:   plugin.Name,
		Cancel: cancel,
	}
	pluginsMu.Lock()
	runningPlugins[plugin.Name] = running
	pluginsMu.Unlock()

	// Try to parse the command
	parts := strings.Fields(startCmd)
	var cmd *exec.Cmd

	if len(parts) > 0 {
		// Check if the executable exists in PATH
		if path, err := exec.LookPath(parts[0]); err == nil {
			// Direct execution (faster)
			if len(parts) > 1 {
				cmd = exec.CommandContext(ctx, path, parts[1:]...)
			} else {
				cmd = exec.CommandContext(ctx, path)
			}
		} else {
			// Fallback to shell
			shell := os.Getenv("SHELL")
			if shell == "" {
				shell = "/bin/sh"
			}
			cmd = exec.CommandContext(ctx, shell, "-c", startCmd)
		}
	} else {
		// Empty command, fallback to shell
		shell := os.Getenv("SHELL")
		if shell == "" {
			shell = "/bin/sh"
		}
		cmd = exec.CommandContext(ctx, shell, "-c", startCmd)
	}

	fmt.Println(plugin.Path)
	cmd.Dir = plugin.Path
	running.Cmd = cmd

	cmd.Env = append(os.Environ(),
		fmt.Sprintf("DEV_SERVER_PORT=%d", GetDevServerPort()),
		fmt.Sprintf("PLUGIN_NAME=%s", plugin.Name),
	)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr

	if err := cmd.Start(); err != nil {
		cancel()
		pluginsMu.Lock()
		if runningPlugins[plugin.Name] == running {
			delete(runningPlugins, plugin.Name)
		}
		pluginsMu.Unlock()
		startErr := fmt.Errorf("failed to start: %w", err)
		emitPluginError(plugin.Name, startErr.Error())
		return startErr
	}

	processDone := make(chan struct{})
	var processErr error
	go func() {
		processErr = cmd.Wait()
		close(processDone)
	}()

	fmt.Printf("[devserver] Started '%s' (pid %d), waiting for registration...\n", plugin.Name, cmd.Process.Pid)

	if err := waitForRegistration(plugin.Name, registrationTimeout, processDone, &processErr); err != nil {
		cancel()
		pluginsMu.Lock()
		if runningPlugins[plugin.Name] == running {
			delete(runningPlugins, plugin.Name)
		}
		pluginsMu.Unlock()
		<-processDone
		startErr := err
		emitPluginError(plugin.Name, startErr.Error())
		return startErr
	}

	emitPluginSuccess(plugin.Name)
	go func() {
		<-processDone
		pluginsMu.Lock()
		if runningPlugins[plugin.Name] != running {
			pluginsMu.Unlock()
			return
		}
		delete(runningPlugins, plugin.Name)
		pluginsMu.Unlock()

		if processErr != nil {
			emitPluginError(plugin.Name, fmt.Sprintf("plugin process exited: %v", processErr))
			return
		}
		emitWailsEvent("plugin:stopped", plugin.Name)
	}()
	return nil
}

// waitForRegistration polls until the plugin registers, exits, or times out.
func waitForRegistration(
	name string,
	timeout time.Duration,
	processDone <-chan struct{},
	processErr *error,
) error {
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	ticker := time.NewTicker(250 * time.Millisecond)
	defer ticker.Stop()

	for {
		pluginsMu.RLock()
		rp, exists := runningPlugins[name]
		port := ""
		if exists {
			port = rp.Port
		}
		pluginsMu.RUnlock()

		if port != "" {
			return nil
		}

		select {
		case <-processDone:
			if *processErr != nil {
				return fmt.Errorf("plugin process exited before registration: %w", *processErr)
			}
			return fmt.Errorf("plugin process exited before registration")
		case <-timer.C:
			return fmt.Errorf("failed to register within %s", timeout)
		case <-ticker.C:
		}
	}
}

// StopAllPlugins kills all running plugin processes.
// Call this from your existing ShutdownServer or onShutdown handler.
func (*PluginRuntimeService) StopAllPlugins() {
	pluginsMu.Lock()
	defer pluginsMu.Unlock()
	for name, rp := range runningPlugins {
		rp.Cancel()
		delete(runningPlugins, name)
		fmt.Printf("[devserver] Stopped plugin '%s'\n\n", name)
	}
}

func emitPluginSuccess(pluginName string) {
	emitWailsEvent("plugin:started", pluginName)
	fmt.Printf("[devserver] ✅ Plugin '%s' ready\n", pluginName)
}

func emitPluginError(pluginName string, reason string) {
	payload := map[string]string{
		"name":   pluginName,
		"reason": reason,
	}
	emitWailsEvent("plugin:error", payload)
	fmt.Printf("[devserver] ❌ Plugin '%s': %s\n", pluginName, reason)
}

func emitWailsEvent(name string, data any) {
	if emitEvent == nil {
		fmt.Printf("[devserver] Cannot emit %q: Wails event emitter is not configured\n", name)
		return
	}
	emitEvent(name, data)
}

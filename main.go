package main

import (
	"embed"
	"log"
	"time"

	devserver "lazy-backend/dev-server"
	projectServices "lazy-backend/services"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// Wails uses Go's `embed` package to embed the frontend files into the binary.
// Any files in the frontend/dist folder will be embedded into the binary and
// made available to the frontend.
// See https://pkg.go.dev/embed for more information.

//go:embed all:frontend/dist
var assets embed.FS

func init() {
	// Register a custom event whose associated data type is string.
	// This is not required, but the binding generator will pick up registered events
	// and provide a strongly typed JS/TS API for them.
	application.RegisterEvent[string]("time")
}

// main function serves as the application's entry point. It initializes the application, creates a window,
// and starts a goroutine that emits a time-based event every second. It subsequently runs the application and
// logs any error that might occur.
func main() {
	projectsService := &projectServices.ProjectsService{}
	dependencyService := &projectServices.DependencyService{}
	pluginService := &projectServices.PluginService{}
	pluginRuntimeService := &devserver.PluginRuntimeService{}
	greetService := &GreetService{}

	options := application.Options{
		Name:        "lazy_backend",
		Description: "Lazy Backend",
		Services: []application.Service{
			application.NewService(projectsService),
			application.NewService(dependencyService),
			application.NewService(pluginService),
			application.NewService(pluginRuntimeService),
			application.NewService(greetService),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	}

	app := application.New(options)
	projectsService.App = app
	dependencyService.App = app
	pluginService.App = app
	devserver.SetEventEmitter(func(name string, data any) {
		app.Event.Emit(name, data)
	})
	go devserver.StartDevServer()
	defer devserver.ShutdownServer()
	defer pluginRuntimeService.StopAllPlugins()

	// Create a new window with the necessary options.
	// 'Title' is the title of the window.
	// 'Mac' options tailor the window when running on macOS.
	// 'BackgroundColour' is the background colour of the window.
	// 'URL' is the URL that will be loaded into the webview.
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title: "lazy-backend",
		// Window sized to the golden ratio (1000 / 618 ≈ 1.618).
		Width:     1000,
		Frameless: true,
		Height:    618,
		Mac: application.MacWindow{
			InvisibleTitleBarHeight: 50,
			Backdrop:                application.MacBackdropTranslucent,
			TitleBar:                application.MacTitleBarHiddenInset,
		},
		BackgroundColour: application.NewRGB(6, 7, 15),
		URL:              "/",
	})

	// Create a goroutine that emits an event containing the current time every second.
	// The frontend can listen to this event and update the UI accordingly.
	go func() {
		for {
			now := time.Now().Format(time.RFC1123)
			app.Event.Emit("time", now)
			time.Sleep(time.Second)
		}
	}()

	// Run the application. This blocks until the application has been exited.
	err := app.Run()

	// If an error occurred while running the application, log it and exit.
	if err != nil {
		log.Fatal(err)
	}
}

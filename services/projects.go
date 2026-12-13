package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type ProjectsService struct {
	App *application.App
}

// ProjectResponse represents the result of a project creation operation
type ProjectResponse struct {
	Created bool   `json:"created"`
	Message string `json:"message"`
}

// ProjectResult represents the result of generic project operations
type ProjectResult struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
}

// GetProjectDir returns the base directory for lazy-backend projects.
func GetProjectDir() (string, error) {
	p := filepath.Join(APP_FOLDER, "projects")
	if _, err := os.Stat(p); os.IsNotExist(err) {
		err := os.MkdirAll(p, 0755)
		if err != nil {
			return "", err
		}
	}

	return p, nil
}

func (s *ProjectsService) SelectProjectOutputPath() (string, error) {
	return openDirectoryDialog(s.App, "Select compiled project destination")
}

// CreateNewProject creates a new project directory with default config files
func (*ProjectsService) CreateNewProject(name, outputPath string) ProjectResponse {
	outputPath = strings.TrimSpace(outputPath)
	if outputPath == "" {
		return ProjectResponse{Created: false, Message: "compiled project destination is required"}
	}

	absoluteOutputPath, err := filepath.Abs(outputPath)
	if err != nil {
		return ProjectResponse{Created: false, Message: err.Error()}
	}
	outputInfo, err := os.Stat(absoluteOutputPath)
	if err != nil {
		return ProjectResponse{Created: false, Message: fmt.Sprintf("invalid compiled project destination: %v", err)}
	}
	if !outputInfo.IsDir() {
		return ProjectResponse{Created: false, Message: "compiled project destination must be a directory"}
	}

	projectRootDir, err := GetProjectDir()
	if err != nil {
		return ProjectResponse{Created: false, Message: err.Error()}
	}

	newProjectPath := filepath.Join(projectRootDir, name)

	if _, err := os.Stat(newProjectPath); !os.IsNotExist(err) {
		return ProjectResponse{Created: false, Message: "project name already exists"}
	}

	err = os.MkdirAll(newProjectPath, 0755)
	if err != nil {
		return ProjectResponse{Created: false, Message: err.Error()}
	}

	// Create env.json
	envData := map[string]interface{}{
		"database": map[string]interface{}{
			"DB_HOST":     "localhost",
			"DB_NAME":     "just_me",
			"DB_PASSWORD": "",
			"DB_PORT":     3306,
			"DB_SSLMODE":  "",
			"DB_TIMEOUT":  5000,
			"DB_USER":     "root",
		},
		"ssh":     []interface{}{},
		"apiKeys": []interface{}{},
	}

	envBytes, _ := json.MarshalIndent(envData, "", "  ")
	err = os.WriteFile(filepath.Join(newProjectPath, "env.json"), envBytes, 0644)
	if err != nil {
		return ProjectResponse{Created: false, Message: err.Error()}
	}

	// Create schema.json
	err = os.WriteFile(filepath.Join(newProjectPath, "schema.json"), []byte("{}"), 0644)
	if err != nil {
		return ProjectResponse{Created: false, Message: err.Error()}
	}

	projectMetadata, err := json.MarshalIndent(map[string]string{"outputPath": absoluteOutputPath}, "", "  ")
	if err != nil {
		return ProjectResponse{Created: false, Message: err.Error()}
	}
	if err := os.WriteFile(filepath.Join(newProjectPath, "project.json"), projectMetadata, 0644); err != nil {
		return ProjectResponse{Created: false, Message: err.Error()}
	}

	return ProjectResponse{Created: true, Message: "project was created"}
}

// DeleteProject deletes a project directory recursively
func (*ProjectsService) DeleteProject(projectName string) ProjectResult {
	projectRootDir, err := GetProjectDir()
	if err != nil {
		return ProjectResult{Success: false, Message: err.Error()}
	}

	projectPath := filepath.Join(projectRootDir, projectName)

	if _, err := os.Stat(projectPath); os.IsNotExist(err) {
		return ProjectResult{Success: false, Message: "Failed to delete project: path does not exist"}
	}

	err = os.RemoveAll(projectPath)
	if err != nil {
		return ProjectResult{Success: false, Message: fmt.Sprintf("Failed to delete project: %v", err)}
	}

	return ProjectResult{Success: true, Message: "Project deleted successfully"}
}

// RenameProject renames a project directory
func (*ProjectsService) RenameProject(oldName string, newName string) ProjectResult {
	projectRootDir, err := GetProjectDir()
	if err != nil {
		return ProjectResult{Success: false, Message: err.Error()}
	}

	oldPath := filepath.Join(projectRootDir, oldName)
	newPath := filepath.Join(projectRootDir, newName)

	if _, err := os.Stat(oldPath); os.IsNotExist(err) {
		return ProjectResult{Success: false, Message: "Failed to rename project: source path does not exist"}
	}

	if _, err := os.Stat(newPath); !os.IsNotExist(err) {
		return ProjectResult{Success: false, Message: "Failed to rename project: target name already exists"}
	}

	err = os.Rename(oldPath, newPath)
	if err != nil {
		return ProjectResult{Success: false, Message: fmt.Sprintf("Failed to rename project: %v", err)}
	}

	return ProjectResult{Success: true, Message: "Project renamed successfully"}
}

func (*ProjectsService) GetProjectOutputPath(projectName string) (string, error) {
	projectRootDir, err := GetProjectDir()
	if err != nil {
		return "", err
	}

	metadataPath := filepath.Join(projectRootDir, projectName, "project.json")
	data, err := os.ReadFile(metadataPath)
	if err != nil {
		return "", fmt.Errorf("read project metadata: %w", err)
	}

	var metadata struct {
		OutputPath string `json:"outputPath"`
	}
	if err := json.Unmarshal(data, &metadata); err != nil {
		return "", fmt.Errorf("parse project metadata: %w", err)
	}
	if strings.TrimSpace(metadata.OutputPath) == "" {
		return "", fmt.Errorf("project %q has no compiled project destination", projectName)
	}

	return metadata.OutputPath, nil
}

// OpenCompiledProject opens the generated project directory in the system file manager.
// It returns false when the generated directory has not been created yet.
func (s *ProjectsService) OpenCompiledProject(projectName string) (bool, error) {
	if projectName == "" || projectName == "." || projectName == ".." ||
		strings.ContainsAny(projectName, `/\`) || filepath.Base(projectName) != projectName {
		return false, fmt.Errorf("invalid project name %q", projectName)
	}

	outputPath, err := s.GetProjectOutputPath(projectName)
	if err != nil {
		return false, err
	}
	projectPath := filepath.Join(outputPath, projectName)
	info, err := os.Stat(projectPath)
	if os.IsNotExist(err) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("check compiled project directory: %w", err)
	}
	if !info.IsDir() {
		return false, fmt.Errorf("compiled project path %q is not a directory", projectPath)
	}
	if s.App == nil {
		return false, fmt.Errorf("Wails application is not configured")
	}

	var command *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		command = exec.Command("explorer", projectPath)
	case "darwin":
		command = exec.Command("open", projectPath)
	default:
		command = exec.Command("xdg-open", projectPath)
	}
	if err := command.Start(); err != nil {
		return false, fmt.Errorf("open compiled project directory: %w", err)
	}
	go func() {
		if err := command.Wait(); err != nil {
			log.Printf("could not open compiled project directory %q: %v", projectPath, err)
		}
	}()

	return true, nil
}

// GetProjectEnv reads the env.json for a given project
func (*ProjectsService) GetProjectEnv(projectName string) (map[string]interface{}, error) {
	projectRootDir, err := GetProjectDir()
	if err != nil {
		return nil, err
	}

	envPath := filepath.Join(projectRootDir, projectName, "env.json")
	if _, err := os.Stat(envPath); os.IsNotExist(err) {
		return make(map[string]interface{}), nil
	}

	data, err := os.ReadFile(envPath)
	if err != nil {
		return nil, err
	}

	var result map[string]interface{}
	err = json.Unmarshal(data, &result)
	if err != nil {
		return nil, err
	}

	return result, nil
}

// ListProjects returns a list of project names found in the project root directory
func (*ProjectsService) ListProjects() ([]string, error) {
	projectRootDir, err := GetProjectDir()
	if err != nil {
		return nil, err
	}
	fmt.Print("nnnjs")
	entries, err := os.ReadDir(projectRootDir)
	if err != nil {
		return nil, err
	}

	projects := []string{}
	for _, entry := range entries {
		if entry.IsDir() {
			projects = append(projects, entry.Name())
		}
	}
	return projects, nil
}

// SaveProjectEnv saves the env.json for a given project
func (*ProjectsService) SaveProjectEnv(projectName string, envData map[string]interface{}) ProjectResult {
	if database, exists := envData["database"]; exists {
		if _, ok := database.(map[string]interface{}); !ok {
			return ProjectResult{Success: false, Message: "database configuration must be an object"}
		}
	}

	projectRootDir, err := GetProjectDir()
	if err != nil {
		return ProjectResult{Success: false, Message: err.Error()}
	}

	envPath := filepath.Join(projectRootDir, projectName, "env.json")

	envBytes, err := json.MarshalIndent(envData, "", "  ")
	if err != nil {
		return ProjectResult{Success: false, Message: fmt.Sprintf("Failed to marshal config: %v", err)}
	}

	err = os.WriteFile(envPath, envBytes, 0644)
	if err != nil {
		return ProjectResult{Success: false, Message: fmt.Sprintf("Failed to write config file: %v", err)}
	}

	return ProjectResult{Success: true, Message: "Configuration saved successfully"}
}

// GetProjectSchema reads the schema.json for a given project
func (*ProjectsService) GetProjectSchema(projectName string) (map[string]IntermediateSchema, error) {
	var schema map[string]IntermediateSchema
	projectRootDir, err := GetProjectDir()
	if err != nil {
		return schema, err
	}

	schemaPath := filepath.Join(projectRootDir, projectName, "schema.json")
	if _, err := os.Stat(schemaPath); os.IsNotExist(err) {
		return schema, nil
	}

	data, err := os.ReadFile(schemaPath)
	if err != nil {
		return schema, err
	}

	err = json.Unmarshal(data, &schema)
	if err != nil {
		return schema, err
	}

	return schema, nil
}

// SaveProjectSchema saves the schema.json for a given project
func (*ProjectsService) SaveProjectSchema(projectName string, schema map[string]IntermediateSchema) ProjectResult {
	projectRootDir, err := GetProjectDir()
	if err != nil {
		return ProjectResult{Success: false, Message: err.Error()}
	}

	schemaPath := filepath.Join(projectRootDir, projectName, "schema.json")

	schemaBytes, err := json.MarshalIndent(schema, "", "  ")
	if err != nil {
		return ProjectResult{Success: false, Message: fmt.Sprintf("Failed to marshal schema: %v", err)}
	}

	err = os.WriteFile(schemaPath, schemaBytes, 0755)
	if err != nil {
		return ProjectResult{Success: false, Message: fmt.Sprintf("Failed to write schema file: %v", err)}
	}

	return ProjectResult{Success: true, Message: "Schema saved successfully"}
}

func SaveRecent(project []map[string]string) {
	projectRootDir := "./app-data"
	if _, err := os.Stat(projectRootDir); os.IsNotExist(err) {
		os.MkdirAll(projectRootDir, 0755)
	}
	projectJson, _ := json.Marshal(project)
	os.WriteFile(path.Join(projectRootDir, "recent.json"), projectJson, 0755)
}

func GetRecent() []map[string]string {
	data, err := os.ReadFile(path.Join(APP_FOLDER, "recent.json"))
	if err != nil {
		return nil
	}
	var recent []map[string]string
	err = json.Unmarshal(data, &recent)
	if err != nil {
		return nil
	}
	return recent
}

func (*ProjectsService) SaveApiSchema(data string, project string) error {
	dir, _ := GetProjectDir()
	err := os.WriteFile(path.Join(dir, project, "api.json"), []byte(data), 0644)
	if err != nil {
		return err
	}
	return nil
}

func (*ProjectsService) GetApiSchema(project string) ([]any, error) {
	dir, _ := GetProjectDir()

	var marshaledData = make([]any, 0)
	data, err := os.ReadFile(path.Join(dir, project, "api.json"))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return marshaledData, nil
		}
		return marshaledData, err
	}

	err = json.Unmarshal(data, &marshaledData)
	return marshaledData, err

}

type ProjectState struct {
	ActiveTabId  int `json:"activeId"`
	OpenedTables []map[string]any
}

func SaveState(project string, state ProjectState) error {
	project, err := resolveProjectPath(project)
	return err
	fmt.Println(project)
	return nil

}

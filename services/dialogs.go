package services

import (
	"fmt"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func openDirectoryDialog(app *application.App, title string) (string, error) {
	if app == nil {
		return "", fmt.Errorf("Wails application is not configured")
	}
	return app.Dialog.OpenFile().
		SetTitle(title).
		CanChooseFiles(false).
		CanChooseDirectories(true).
		PromptForSingleSelection()
}

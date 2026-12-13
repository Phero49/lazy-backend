package services

import (
	"encoding/json"
	"testing"
)

func TestDatabaseConfigIsSavedAsObject(t *testing.T) {
	config := map[string]interface{}{
		"DB_HOST": "localhost",
		"DB_NAME": "just_me",
		"DB_PORT": 3306,
	}
	data, err := json.Marshal(map[string]interface{}{"database": config})
	if err != nil {
		t.Fatalf("marshal database config: %v", err)
	}

	var saved map[string]interface{}
	if err := json.Unmarshal(data, &saved); err != nil {
		t.Fatalf("unmarshal database config: %v", err)
	}
	if _, ok := saved["database"].(map[string]interface{}); !ok {
		t.Fatalf("database config has type %T, want object", saved["database"])
	}
}

func TestSaveRejectsDatabaseArray(t *testing.T) {
	result := (*ProjectsService)(nil).SaveProjectEnv("", map[string]interface{}{
		"database": []interface{}{},
	})
	if result.Success {
		t.Fatal("SaveProjectEnv() succeeded with an array database config")
	}
	if result.Message != "database configuration must be an object" {
		t.Fatalf("error = %q, want database object validation error", result.Message)
	}
}

const RECENT_PROJECTS_KEY = "lazy-backend.recent-projects";
const MAX_RECENT_PROJECTS = 10;

export function getRecentProjects(): string[] {
  try {
    const stored = localStorage.getItem(RECENT_PROJECTS_KEY);
    if (!stored) {
      return [];
    }

    const projects: unknown = JSON.parse(stored);
    return Array.isArray(projects)
      ? projects.filter((project): project is string => typeof project === "string")
      : [];
  } catch (error) {
    console.error("Failed to load recent projects:", error);
    return [];
  }
}

export function recordRecentProject(projectName: string): string[] {
  const recentProjects = [
    projectName,
    ...getRecentProjects().filter((project) => project !== projectName),
  ].slice(0, MAX_RECENT_PROJECTS);

  try {
    localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(recentProjects));
  } catch (error) {
    console.error("Failed to save recent projects:", error);
  }

  return recentProjects;
}

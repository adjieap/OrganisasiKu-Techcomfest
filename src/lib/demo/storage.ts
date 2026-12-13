import { createSeedWorkspaceData, FALLBACK_REFERENCE_DATE } from "./seed";
import type {
  CreateActivityInput,
  CreateDocumentLinkInput,
  CreateTaskInput,
  DemoActivity,
  DemoActivityStatus,
  DemoDocumentLink,
  DemoTask,
  DemoTaskStatus,
  DemoWorkspaceData,
  UpdateActivityInput,
} from "./types";

export const DEMO_STORAGE_KEY = "organisasiku:demo:workspace:v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isValidWorkspaceData(value: unknown): value is DemoWorkspaceData {
  if (!isRecord(value)) return false;
  if (value.schemaVersion !== 1) return false;
  if (!isRecord(value.organization)) return false;
  if (!Array.isArray(value.members)) return false;
  if (!Array.isArray(value.activities)) return false;
  return typeof value.organization.name === "string";
}

export function loadDemoWorkspace(
  storage: Pick<Storage, "getItem"> | null | undefined,
  referenceDate: string = FALLBACK_REFERENCE_DATE,
): DemoWorkspaceData {
  if (!storage) {
    return createSeedWorkspaceData(referenceDate);
  }
  try {
    const raw = storage.getItem(DEMO_STORAGE_KEY);
    if (!raw) {
      return createSeedWorkspaceData(referenceDate);
    }
    const parsed: unknown = JSON.parse(raw);
    if (isValidWorkspaceData(parsed)) {
      return parsed;
    }
  } catch {
    // Corrupted local demo payload falls back cleanly to typed seed data.
  }
  return createSeedWorkspaceData(referenceDate);
}

export function saveDemoWorkspace(
  storage: Pick<Storage, "setItem"> | null | undefined,
  data: DemoWorkspaceData,
): void {
  if (!storage) return;
  try {
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode write restrictions gracefully.
  }
}

export function resetDemoWorkspace(
  storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined,
  referenceDate: string = FALLBACK_REFERENCE_DATE,
): DemoWorkspaceData {
  const fresh = createSeedWorkspaceData(referenceDate);
  if (storage) {
    try {
      storage.removeItem(DEMO_STORAGE_KEY);
      storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore storage write restriction.
    }
  }
  return fresh;
}

function createSlugId(prefix: string, title: string, existingIds: Set<string>): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  const base = `${prefix}-${slug || "item"}`;
  if (!existingIds.has(base)) return base;
  let counter = 2;
  while (existingIds.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export function createActivityInWorkspace(
  data: DemoWorkspaceData,
  input: CreateActivityInput,
): { next: DemoWorkspaceData; created: DemoActivity } {
  const existingIds = new Set(data.activities.map((a) => a.id));
  const id = createSlugId("act", input.title, existingIds);

  const normalizedDivisions = input.divisionNames
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  const finalDivisionNames =
    normalizedDivisions.length > 0 ? normalizedDivisions : ["Inti Kepanitiaan"];

  const divIds = new Set<string>();
  const divisions = finalDivisionNames.map((name) => {
    const divId = createSlugId("div", name, divIds);
    divIds.add(divId);
    return {
      id: divId,
      name,
      coordinatorMemberId: null,
      memberIds: [],
    };
  });

  const created: DemoActivity = {
    id,
    title: input.title.trim(),
    period: input.period.trim() || data.organization.activePeriod,
    description: input.description.trim(),
    location: input.location.trim() || "Lingkungan Kampus UNDIP",
    status: input.status,
    startDate: input.startDate,
    endDate: input.endDate,
    chairName: input.chairName.trim(),
    divisions,
    tasks: [],
    documents: [],
    externalMemberIds: [],
  };

  return {
    created,
    next: {
      ...data,
      activities: [created, ...data.activities],
    },
  };
}

export function updateActivityInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  input: UpdateActivityInput,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      // Archived events are read-only in-app per PRODUCT.md
      if (activity.status === "archived") return activity;
      return {
        ...activity,
        title: input.title.trim(),
        period: input.period.trim() || activity.period,
        description: input.description.trim(),
        location: input.location.trim() || activity.location,
        status: input.status,
        startDate: input.startDate,
        endDate: input.endDate,
        chairName: input.chairName.trim(),
      };
    }),
  };
}

export function updateActivityStatusInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  nextStatus: DemoActivityStatus,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      return {
        ...activity,
        status: nextStatus,
      };
    }),
  };
}

export function deleteActivityInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.filter((activity) => {
      if (activity.id !== activityId) return true;
      // Archived records remain read-only and protected from deletion in demo mode
      return activity.status === "archived";
    }),
  };
}

export function updateTaskStatusInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  taskId: string,
  nextStatus: DemoTaskStatus,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      return {
        ...activity,
        tasks: activity.tasks.map((task) =>
          task.id === taskId ? { ...task, status: nextStatus } : task,
        ),
      };
    }),
  };
}

export function addTaskInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  input: CreateTaskInput,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      const existingIds = new Set(activity.tasks.map((t) => t.id));
      const newTask: DemoTask = {
        id: createSlugId("tsk", input.title, existingIds),
        divisionId: input.divisionId,
        title: input.title.trim(),
        assigneeName: input.assigneeName.trim(),
        dueDate: input.dueDate,
        status: input.status ?? "todo",
      };
      return {
        ...activity,
        tasks: [...activity.tasks, newTask],
      };
    }),
  };
}

export function addDocumentLinkInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  input: CreateDocumentLinkInput,
  updatedAt: string,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      const existingIds = new Set(activity.documents.map((d) => d.id));
      const newDoc: DemoDocumentLink = {
        id: createSlugId("doc", input.title, existingIds),
        title: input.title.trim(),
        category: input.category,
        url: input.url.trim(),
        visibility: input.visibility,
        updatedAt,
      };
      return {
        ...activity,
        documents: [newDoc, ...activity.documents],
      };
    }),
  };
}

export function updateTaskInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  taskId: string,
  input: Partial<Pick<DemoTask, "title" | "divisionId" | "assigneeName" | "dueDate" | "status">>,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      return {
        ...activity,
        tasks: activity.tasks.map((task) => {
          if (task.id !== taskId) return task;
          return {
            ...task,
            title: input.title !== undefined ? input.title.trim() : task.title,
            divisionId: input.divisionId ?? task.divisionId,
            assigneeName:
              input.assigneeName !== undefined
                ? input.assigneeName.trim()
                : task.assigneeName,
            dueDate: input.dueDate ?? task.dueDate,
            status: input.status ?? task.status,
          };
        }),
      };
    }),
  };
}

export function addDivisionInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  name: string,
): DemoWorkspaceData {
  const trimmed = name.trim();
  if (!trimmed) return data;
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      const existingIds = new Set(activity.divisions.map((d) => d.id));
      return {
        ...activity,
        divisions: [
          ...activity.divisions,
          {
            id: createSlugId("div", trimmed, existingIds),
            name: trimmed,
            coordinatorMemberId: null,
            memberIds: [],
          },
        ],
      };
    }),
  };
}

export function updateDivisionInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  divisionId: string,
  name: string,
): DemoWorkspaceData {
  const trimmed = name.trim();
  if (!trimmed) return data;
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      return {
        ...activity,
        divisions: activity.divisions.map((division) =>
          division.id === divisionId ? { ...division, name: trimmed } : division,
        ),
      };
    }),
  };
}

export function deleteDivisionInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  divisionId: string,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      if (activity.divisions.length <= 1) return activity;
      const hasTasks = activity.tasks.some((t) => t.divisionId === divisionId);
      if (hasTasks) return activity;
      return {
        ...activity,
        divisions: activity.divisions.filter((d) => d.id !== divisionId),
      };
    }),
  };
}

export function updateDocumentLinkInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  documentId: string,
  input: Partial<CreateDocumentLinkInput>,
  updatedAt: string,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      return {
        ...activity,
        documents: activity.documents.map((doc) => {
          if (doc.id !== documentId) return doc;
          return {
            ...doc,
            title: input.title !== undefined ? input.title.trim() : doc.title,
            category: input.category ?? doc.category,
            url: input.url !== undefined ? input.url.trim() : doc.url,
            visibility: input.visibility ?? doc.visibility,
            updatedAt,
          };
        }),
      };
    }),
  };
}

export function deleteDocumentLinkInWorkspace(
  data: DemoWorkspaceData,
  activityId: string,
  documentId: string,
): DemoWorkspaceData {
  return {
    ...data,
    activities: data.activities.map((activity) => {
      if (activity.id !== activityId) return activity;
      if (activity.status === "archived") return activity;
      return {
        ...activity,
        documents: activity.documents.filter((doc) => doc.id !== documentId),
      };
    }),
  };
}

export function isValidExternalHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

// src/app.ts
// This file uses strict typing, enums, generics and manipulates the DOM safely.

interface Task {
  id: string;
  title: string;
  description?: string;
  completed: boolean;
  createdAt: number;
}

enum FilterStatus {
  All = "All",
  Completed = "Completed",
  Pending = "Pending",
}

/**
 * Generic storage helper that saves/loads typed data to/from localStorage
 */
class StorageManager<T> {
  constructor(private key: string) {}

  save(data: T): void {
    localStorage.setItem(this.key, JSON.stringify(data));
  }

  load(): T | null {
    const raw = localStorage.getItem(this.key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      console.warn("Failed to parse localStorage for key", this.key);
      return null;
    }
  }

  clear(): void {
    localStorage.removeItem(this.key);
  }
}

class TaskService {
  private tasks: Task[] = [];
  private storage = new StorageManager<task[]>("task-tracker-v1");

  constructor() {
    const persisted = this.storage.load();
    if (persisted && Array.isArray(persisted)) {
      this.tasks = persisted;
    } else {
      this.tasks = [];
    }
  }

  getAll(): Task[] {
    // return a copy to avoid direct mutation
    return [...this.tasks];
  }

  add(task: Omit<Task, "id" | "createdAt">): Task {
    const newTask: Task = {
      id: cryptoRandomId(),
      createdAt: Date.now(),
      ...task,
    };
    this.tasks.unshift(newTask);
    this.flush();
    return newTask;
  }

  update(id: string, patch: Partial<Omit<Task, "id" | "createdAt">>): Task | null {
    const idx = this.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    this.tasks[idx] = { ...this.tasks[idx], ...patch };
    this.flush();
    return this.tasks[idx];
  }

  delete(id: string): boolean {
    const before = this.tasks.length;
    this.tasks = this.tasks.filter((t) => t.id !== id);
    const changed = this.tasks.length !== before;
    if (changed) this.flush();
    return changed;
  }

  toggleComplete(id: string): Task | null {
    const idx = this.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    this.tasks[idx].completed = !this.tasks[idx].completed;
    this.flush();
    return this.tasks[idx];
  }

  private flush(): void {
    this.storage.save(this.tasks);
  }
}

/* ---------- UI / DOM Utilities ---------- */

const qs = <K extends keyof HTMLElementTagNameMap>(selector: string): HTMLElementTagNameMap[K] | null =>
  document.querySelector(selector);

const q = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el as T;
};

function createElement<K extends keyof HTMLElementTagNameMap>(tag: K, classes?: string[], attrs?: Record<string,string>) {
  const el = document.createElement(tag);
  if (classes) el.classList.add(...classes);
  if (attrs) {
    Object.entries(attrs).forEach(([k,v]) => el.setAttribute(k,v));
  }
  return el;
}

function cryptoRandomId(len = 8): string {
  // small helper using crypto API
  return [...crypto.getRandomValues(new Uint8Array(len))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, len);
}

/* ---------- App Initialization & Rendering ---------- */

const taskService = new TaskService();

const elements = {
  form: q<HTMLFormElement>("#task-form"),
  inputTitle: q<HTMLInputElement>("#title"),
  inputDesc: q<HTMLInputElement>("#description"),
  taskList: q<HTMLUListElement>("#task-list"),
  countTotal: q<HTMLSpanElement>("#count-total"),
  filterBtns: Array.from(document.querySelectorAll<HTMLButtonElement>(".filter-btn")),
};

let activeFilter: FilterStatus = FilterStatus.All;

function render() {
  const tasks = taskService.getAll();

  // apply filter
  const filtered = tasks.filter((t) => {
    if (activeFilter === FilterStatus.All) return true;
    if (activeFilter === FilterStatus.Completed) return t.completed;
    if (activeFilter === FilterStatus.Pending) return !t.completed;
    return true;
  });

  elements.taskList.innerHTML = "";

  filtered.forEach((task) => {
    const li = createElement("li", ["task-item"]);
    if (task.completed) li.classList.add("completed");

    const checkbox = createElement("input") as HTMLInputElement;
    checkbox.type = "checkbox";
    checkbox.checked = task.completed;
    checkbox.addEventListener("change", () => {
      taskService.toggleComplete(task.id);
      render();
    });

    const content = createElement("div");
    content.style.minWidth = "0";
    const title = createElement("div", ["title"]);
    title.textContent = task.title;

    const desc = createElement("div", ["desc"]);
    desc.textContent = task.description ?? "";

    // small meta
    const meta = createElement("div", ["small"]);
    meta.textContent = `Added ${new Date(task.createdAt).toLocaleString()}`;

    content.appendChild(title);
    if (task.description) content.appendChild(desc);
    content.appendChild(meta);

    const right = createElement("div", ["right"]);

    // Edit button
    const editBtn = createElement("button", ["icon-btn"]);
    editBtn.title = "Edit";
    editBtn.textContent = "✏️";
    editBtn.addEventListener("click", () => onEditTask(task));

    // Delete button
    const delBtn = createElement("button", ["icon-btn"]);
    delBtn.title = "Delete";
    delBtn.textContent = "🗑️";
    delBtn.addEventListener("click", () => {
      const confirmed = confirm(`Delete task "${task.title}"?`);
      if (confirmed) {
        taskService.delete(task.id);
        render();
      }
    });

    right.appendChild(editBtn);
    right.appendChild(delBtn);

    li.appendChild(checkbox);
    li.appendChild(content);
    li.appendChild(right);

    elements.taskList.appendChild(li);
  });

  elements.countTotal.textContent = String(tasks.length);
  // update filter active state
  elements.filterBtns.forEach((btn) => {
    const f = btn.dataset.filter as FilterStatus | undefined;
    if (!f) return;
    if (f === activeFilter) btn.classList.add("active");
    else btn.classList.remove("active");
  });
}

function onEditTask(task: Task) {
  // simple inline prompt editor. Could be replaced by modal.
  const newTitle = prompt("Edit title", task.title);
  if (newTitle === null) return; // user cancelled
  const newDesc = prompt("Edit description (leave empty to clear)", task.description ?? "");
  taskService.update(task.id, {
    title: newTitle.trim() || task.title,
    description: newDesc === null ? task.description : (newDesc.trim() || undefined),
  });
  render();
}

/* ---------- Event Wiring ---------- */

elements.form.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const title = elements.inputTitle.value.trim();
  const description = elements.inputDesc.value.trim();
  if (!title) {
    elements.inputTitle.focus();
    return;
  }
  taskService.add({ title, description: description || undefined, completed: false });
  elements.form.reset();
  elements.inputTitle.focus();
  render();
});

elements.filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const f = btn.dataset.filter as FilterStatus | undefined;
    if (!f) return;
    activeFilter = f;
    render();
  });
});

/* Initial render */
render();

/* Optional: expose for debugging */
(window as any).taskService = taskService;

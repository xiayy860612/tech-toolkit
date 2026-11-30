import "server-only";
import { randomBytes } from "node:crypto";
import type { NewSession, PlatformSession, SessionStore } from "./store";

/** 进程内存实现（单实例；重启后会话全部丢失，见 AGENTS.md 已知限制） */
export class MemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, PlatformSession>();

  async create(data: NewSession): Promise<PlatformSession> {
    const session: PlatformSession = { ...data, id: randomBytes(32).toString("base64url") };
    this.sessions.set(session.id, session);
    return session;
  }

  async get(id: string): Promise<PlatformSession | null> {
    return this.sessions.get(id) ?? null;
  }

  async update(id: string, patch: Partial<NewSession>): Promise<PlatformSession | null> {
    const current = this.sessions.get(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    this.sessions.set(id, next);
    return next;
  }

  async destroy(id: string): Promise<void> {
    this.sessions.delete(id);
  }
}

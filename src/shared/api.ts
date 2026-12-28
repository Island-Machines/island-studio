// Everything the window may ask the desktop side to do. The window has no other way out.
import type { Pack, Project } from './format.ts'

export interface Settings {
  theme: 'system' | 'light' | 'dark'
  textSize: number
  recent: string[]
  lessons: string[]
  robots: RealRobot[]
  /** The add-on for everything made here. No two computers have the same, so a shared one never replaces yours. */
  mine: string
}
/** A robot that is really there. Studio reaches the computer inside it. */
export interface RealRobot {
  id: string
  name: string
  host: string
  port: number
  user: string
  /** There is a saved password */
  saved: boolean
}
export interface Card {
  path: string
  name: string
  mode: Project['mode']
  lesson?: string
  /** Made with an older Island Studio, which this one cannot open */
  old?: boolean
  changed: number
}
export interface Open {
  path: string
  project: Project
  files: Record<string, string>
}
export type InstalledPack = Pack & { builtin: boolean; base: string }
export interface Info {
  version: string
  platform: string
  folder: string
  settings: Settings
  packs: InstalledPack[]
  /** Add-ons that could not be read */
  broken: { folder: string; message: string }[]
}
export interface Preview {
  token: string
  pack: Pack
  files: string[]
  replaces?: string
}

export interface Api {
  info(): Info
  settings(change: Partial<Settings>): Settings
  link(url: string): void

  projects(): Card[]
  createProject(project: Omit<Project, 'format'>, files: Record<string, string>): Open
  chooseProject(): Open | undefined
  /** Unpacks a .island file that somebody dropped onto the window */
  openDropped(path: string): Open
  openProject(path: string): Open
  saveProject(path: string, project: Project, files: Record<string, string | null>): void
  renameProject(path: string, name: string): string
  copyProject(path: string, name: string): Open
  deleteProject(path: string): void
  shareProject(path: string): string | undefined
  showProject(path: string): void
  /** Copies a complete project out of an add-on */
  startFrom(pack: string, folder: string, name: string, lesson?: string): Open

  choosePack(): Preview | undefined
  readDropped(path: string): Preview
  installPack(token: string): Info
  savePack(pack: Pack): Info
  removePack(id: string): Info
  sharePack(id: string): string | undefined

  /** Whether this computer can lock passwords away */
  canKeepPasswords(): boolean
  saveRobot(robot: Omit<RealRobot, 'saved'>, password?: string): Settings
  removeRobot(id: string): Settings
  testRobot(id: string, password?: string): string
  runOnRobot(id: string, files: Record<string, string>, password?: string): void
  typeToRobot(text: string): void
  stopRobot(): void
  emergencyStop(id: string, password?: string): void
  /** A program that is still on its way to the robot will not start there. */
  cancelStart(): void
}
export interface Events {
  /** Text from the running program */
  text: string
  /** The program or the connection ended, with the reason if it was not planned */
  ended: { message?: string; file?: string; line?: number }
}

export interface Bridge {
  call<K extends keyof Api>(name: K, ...args: Parameters<Api[K]>): Promise<ReturnType<Api[K]>>
  on<K extends keyof Events>(name: K, hear: (value: Events[K]) => void): () => void
  pathOf(file: File): string
}

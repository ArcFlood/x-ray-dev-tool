export interface XrayAdapter {
  roles: string[];
  roleDefaults?: Record<string, string[]>;
  listPeople(): Promise<{ id: string | number; name: string; role: string }[]>;
  signInAs(id: string): Promise<unknown>;
  currentUser(): Promise<{ id: string | number; name?: string; role: string; perms: string[] }>;
}
export declare function mount(adapter: XrayAdapter): Promise<void>;

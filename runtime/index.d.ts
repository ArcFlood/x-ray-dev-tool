export interface XrayAdapter {
  roles: string[];
  roleDefaults?: Record<string, string[]>;
  listPeople(): Promise<{ id: string | number; name: string; role: string }[]>;
  signInAs(id: string): Promise<unknown>;
  currentUser(): Promise<{ id: string | number; name?: string; role: string; perms: string[] }>;
  /** Optional. Files a finished run's text report in the app's own bug tracker; may return a suffix like " as bug #12". */
  fileBug?(text: string): Promise<string | void>;
}
export declare function mount(adapter: XrayAdapter): Promise<void>;

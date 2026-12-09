// A gate is 'perm:<key>' or 'role:<role>', several joined by '|'; any one part opens it. No gate opens for everyone.
export function gateOpen(gate, user) {
  if (!gate) return true;
  return gate.split('|').some((part) => {
    const [kind, key] = part.trim().split(':');
    if (kind === 'perm') return user.perms.includes(key);
    if (kind === 'role') return user.role === key;
    return false;
  });
}

// Checklist exceptions win over the gate: 'hide: client.' or 'show: partner.'
export function expectVisible(item, user) {
  if (item.hide?.includes(user.role)) return false;
  if (item.show?.includes(user.role)) return true;
  return gateOpen(item.gate, user);
}

// Roles whose default perms open the gate (per-person overrides can still differ).
export function rolesFor(gate, roleDefaults) {
  return Object.keys(roleDefaults).filter((role) => gateOpen(gate, { role, perms: roleDefaults[role] }));
}

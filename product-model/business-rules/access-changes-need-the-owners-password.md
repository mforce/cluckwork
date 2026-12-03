---
appliesTo:
- type: capability
  id: create-user
- type: capability
  id: reset-user-password
- type: capability
  id: change-user-role
- type: capability
  id: change-user-email
- type: capability
  id: disable-user
- type: capability
  id: enable-user
- type: capability
  id: assign-flock
- type: capability
  id: unassign-flock
- type: capability
  id: connect-app
references:
- kind: code
  role: implementation
  target: src/Cluckwork.Infrastructure/Modules/Access/Identity/StepUpGrantService.cs
- kind: doc
  role: context
  target: docs/plans/606-step-up-flock-scope/01-threat-model.md
---

# Changing who can sign in or what they may do requires fresh step-up confirmation

Creating a person, resetting a password, changing a role or login email, disabling or enabling a person, resetting a user's two-factor authentication, removing a user's passkeys, assigning or removing a flock, managing one's own two-factor authentication or passkeys, and approving a connected app each spend a single-use step-up proof that lasts five minutes. A person with a passkey confirms with their passkey alone when passkeys are on and usable at the address (and may switch to password plus authenticator or recovery code if they also have an authenticator app); a person with two-factor authentication and no passkey confirms with their password and a code; a person with neither confirms with their current password alone. A person who has only passkeys where passkeys cannot be used cannot confirm until passkeys can run or another Owner removes their passkeys. Every refusal reason gives the same denial. Editing a display name needs no proof.

## Rationale

A stolen but still valid session must not be enough to create or widen durable access.

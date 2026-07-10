# SSH Hardening Runbook & Reference Deployment
This document outlines the security hardening standards for SSH access on Fabrik's Phase 1 client-side and server-side virtual machines. It contains the production VM hardening rules and guides the operation of the sandbox reference containers.

---

## 1. Production Hardening Specification

Apply these changes to `/etc/ssh/sshd_config` on both client-side and server-side hosts:

### Configuration Directives

```ini
# Use the non-default port configured in sandbox.config.yaml
Port 2222

# Protocol level restrictions
Protocol 2
MaxAuthTries 3

# Authentication limits
PubkeyAuthentication yes
PasswordAuthentication no
PermitEmptyPasswords no
PermitRootLogin no

# Session timeout rules (Disconnect idle sessions after 10 minutes)
ClientAliveInterval 300
ClientAliveCountMax 2

# User access restriction
AllowGroups ssh-users
```

### Apply Configuration Changes
Always validate the syntax before reloading the daemon to prevent lockouts:
```bash
# Validate config syntax
sudo sshd -t

# If no errors, reload the daemon
sudo systemctl reload sshd
```

---

## 2. Host Firewall & Brute-Force Mitigation

### UFW Firewall Rules (Debian/Ubuntu)
Restrict SSH traffic only to the custom port and optionally allowlist source IPs:
```bash
# Default policies
sudo ufw default deny incoming
sudo ufw default allow outgoing

# Allow SSH on custom port from anywhere (or specify IP subnet)
sudo ufw allow 2222/tcp comment 'Hardened SSH Access'

# Enable firewall
sudo ufw enable
```

### Fail2ban Integration
Install Fail2ban to automatically block IPs with consecutive authentication failures.
Create `/etc/fail2ban/jail.local`:
```ini
[sshd]
enabled = true
port = 2222
filter = sshd
logpath = /var/log/auth.log
maxretry = 3
findtime = 600
bantime = 3600
```
Start and enable the fail2ban service:
```bash
sudo systemctl enable fail2ban --now
```

---

## 3. Sandbox Reference Containers (Demonstration)

To prove out this configuration in a local sandbox, we provide a separate Compose configuration containing two pre-configured containers:
- `ssh-client-host` (simulates client VM)
- `ssh-server-host` (simulates server VM)

### Files and Verification

- The reference configuration is located in [docker-compose.ssh.yml](file:///d:/Fabrik/infra/docker-compose.ssh.yml).
- Hardened configs are in [sshd_config_reference](file:///d:/Fabrik/infra/ssh/sshd_config_reference).

To build and start the reference SSH sandbox:
```bash
docker compose -f infra/docker-compose.ssh.yml up --build -d
```

Verify that password logins are rejected and key-based login succeeds:
```bash
# S-01: Key-based login succeeds (using generated demo keys)
ssh -p 2222 -i infra/ssh/id_rsa_demo user@localhost

# S-02: Password authentication is rejected (refuses to prompt or fails immediately)
ssh -p 2222 -o PreferredAuthentications=password user@localhost
```

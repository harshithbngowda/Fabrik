FROM alpine:latest

# Install OpenSSH server
RUN apk add --no-cache openssh-server bash shadow

# Create ssh-users group and user "user"
RUN groupadd ssh-users && \
    useradd -m -s /bin/bash -g ssh-users user

# Generate host keys and set permissions
RUN ssh-keygen -A && \
    mkdir -p /home/user/.ssh && \
    chmod 700 /home/user/.ssh && \
    chown -R user:ssh-users /home/user/.ssh

# Expose the hardened SSH port
EXPOSE 2222

CMD ["/usr/sbin/sshd", "-D", "-e"]

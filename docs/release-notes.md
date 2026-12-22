Outask is a lightweight task tracker for personal projects and your AI harness.

## Downloads

- [Linux x64](https://github.com/henryh/outask/releases/download/v1.11.2/Outask-1.11.2-linux-x64.tar.gz)
- [macOS Apple silicon](https://github.com/henryh/outask/releases/download/v1.11.2/Outask-1.11.2-macos-arm64.tar.gz)
- [Windows x64](https://github.com/henryh/outask/releases/download/v1.11.2/Outask-1.11.2-windows-x64.tar.gz)

## What's new

- Install Outask on Linux x64 and macOS with Apple silicon in [one terminal command](https://github.com/henryh/outask/blob/v1.11.2/docs/install.md#install-with-curl).
- Get Outask as `@henryh/outask` through [GitHub Packages](https://github.com/henryh/outask/blob/v1.11.2/docs/releases.md#github-packages-publication).
- MCP read tools now explain that `fields` takes exact names and show how to discover them with `get_task`.

## Install

Requires Node.js 22.23.3 or later on PATH. Extract the archive and open the directory Outask in a terminal.

Linux:
```sh
./install.sh
```

macOS:
```sh
./Install.command
```

Windows:
```text
./Install.cmd  # PowerShell
Install.cmd   & rem cmd.exe
```

## Run

Open a new terminal. From a project directory:
```sh
outask create --title "Write release notes"
outask list --format table
```

## Documentation

- [Basic use](https://github.com/henryh/outask/blob/v1.11.2/README.md#basic-use)
- [Full operator reference](https://github.com/henryh/outask/blob/v1.11.2/app/README.md)
- [MCP setup](https://github.com/henryh/outask/blob/v1.11.2/app/mcp/README.md)

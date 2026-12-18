#!/bin/sh
# Sets up the reply digest on macOS: a virtual environment with the Anthropic SDK, a launchd job
# that runs digest.py every 3 hours, and a second one that stays running and writes reply options
# when you ask for them in the dashboard. Run it again after moving the folder.
#   ./install-macos.sh            install or update
#   ./install-macos.sh remove     stop both jobs and delete them
set -e
cd "$(dirname "$0")"
DIR="$(pwd)"
LABEL="dev.xvault.digest"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
WATCH="dev.xvault.replies"
WATCH_PLIST="$HOME/Library/LaunchAgents/$WATCH.plist"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootout "gui/$(id -u)/$WATCH" 2>/dev/null || true
if [ "$1" = "remove" ]; then
  rm -f "$PLIST" "$WATCH_PLIST"
  echo "Removed the digest jobs."
  exit 0
fi

[ -f config.json ] || { echo "config.json is missing. Copy config.example.json to config.json and fill in the two keys."; exit 1; }
[ -f profile.md ] || echo "Note: profile.md is missing. Copy profile.example.md to profile.md so the drafts sound like you."

python3 -m venv .venv
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r requirements.txt
chmod 600 config.json

mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$DIR/.venv/bin/python</string><string>$DIR/digest.py</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>StartInterval</key><integer>10800</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$DIR/scheduler.out</string>
  <key>StandardErrorPath</key><string>$DIR/scheduler.err</string>
</dict>
</plist>
PLIST
cat > "$WATCH_PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$WATCH</string>
  <key>ProgramArguments</key>
  <array><string>$DIR/.venv/bin/python</string><string>$DIR/digest.py</string><string>--watch</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DIR/scheduler.out</string>
  <key>StandardErrorPath</key><string>$DIR/scheduler.err</string>
</dict>
</plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl bootstrap "gui/$(id -u)" "$WATCH_PLIST"
echo "Installed. The digest runs now and then every 3 hours, and reply options are written when you ask for them. See $DIR/digest.log"

#!/bin/sh
# A stand-in agent for screenshots (npm run screenshots): prints a made-up transcript, then reports
# a status to Herdr the way agents do (OSC 7501), so Herdr lists it as that agent. Runs nothing.
# Usage: agent.sh <app> <state> <transcript file>
app="$1" state="$2" transcript="$3"
printf '\033]0;%s\007' "$app"
cat "$transcript"
printf '\033]7501;state=%s:app=%s\007' "$state" "$app"
exec sleep 86400

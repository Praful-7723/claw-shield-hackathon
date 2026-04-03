#!/bin/bash
set -e
echo "Starting build..."
rm -rf /tmp/claw_shield_hackathon_submission
mkdir -p /tmp/claw_shield_hackathon_submission
rsync -av --exclude="node_modules" --exclude=".build" --exclude="__pycache__" --exclude=".env" --exclude=".env.*" --exclude="*.DS_Store" --exclude="claw_shield_submission.zip" "/Users/prafula/Desktop/claw sheild hackhathon/" "/tmp/claw_shield_hackathon_submission/" || true
cd /tmp
echo "Zipping..."
zip -ry "/Users/prafula/Desktop/claw sheild hackhathon/claw_shield_submission.zip" claw_shield_hackathon_submission
echo "Cleaning up..."
rm -rf /tmp/claw_shield_hackathon_submission
echo "Done"

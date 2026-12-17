# ADR 0007: Production container storage

Status: accepted direction; integration and restore remain release gates.

Production Compose runs one private RustFS instance and stores its data and
Laravel storage in separate host directories. The default Laravel disk remains
local until an operator provisions a private bucket, grants an application
credential and selects S3. Development keeps its own isolated host directories.
This avoids changing the disk of an existing installation silently and
allows host operators to locate persistent data.

One host and one RustFS data directory do not provide high availability or a
backup. Operators must protect the directories, arrange independent backups,
test restore and follow a verified migration before switching existing storage.
Container logs remain structured, rotated Docker logs. See the
[deployment guide](../development/docker.md#production-deployment).

# How this site runs

No cloud host. This site is served by an HP Z420 running FreeBSD, with one jail per service and bhyve Linux VMs for the apps that only ship for Docker. Besides this site it runs my own Git server (Forgejo, mirroring my GitHub), my email, a Minecraft server, Valheim and Sons of the Forest servers I start when they're needed, and willbot, my local AI assistant. Behind my VPN it also keeps my passwords (Vaultwarden), files and calendar (Nextcloud), photos (Immich), databases (PostgreSQL) and monitoring (Prometheus).

## The machine
- **Intel Xeon E5-2697 v2:** 12 cores / 24 threads.
- **64 GB DDR3 ECC memory:** Error-correcting RAM, which ZFS is happiest with.
- **256 GB SSD:** The boot drive. FreeBSD runs from here.
- **~2 TB mirrored ZFS pool:** Two drives holding the same data, so one can fail without losing anything.
- **1 TB secondary ZFS pool:** A second pool for everything else.

Full, interactive page: https://braydenpaterson.ca/how-it-runs.html

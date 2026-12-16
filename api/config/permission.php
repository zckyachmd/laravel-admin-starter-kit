<?php

return [
    // teams: choose Spatie's team-scoped or single-instance schema before app:install.
    // The installation locks this choice; do not toggle it against an existing database.
    'teams' => true,

    // register_permission_check_method: keep Spatie automatic Gate registration off.
    // Portal policies own account eligibility, instance roles and scoped team checks.
    'register_permission_check_method' => false,
];

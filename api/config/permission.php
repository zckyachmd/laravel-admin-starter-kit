<?php

return [
    // A derived app may override this before its first successful installation.
    'teams' => true,

    // Legacy account eligibility remains authoritative until the audited RBAC cutover.
    'register_permission_check_method' => false,
];

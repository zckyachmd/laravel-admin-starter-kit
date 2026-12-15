<?php

return [
    // A derived app may override this before its first successful installation.
    'teams' => true,

    // Enable only after successful operator reconciliation with app:install.
    'enforce_portal_access' => false,

    // App-owned policies always check account eligibility before checking permissions.
    'register_permission_check_method' => false,
];

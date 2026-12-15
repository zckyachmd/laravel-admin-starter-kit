<?php

return [
    // A derived app may override this before its first successful installation.
    'teams' => true,

    // App-owned policies always check account eligibility before checking permissions.
    'register_permission_check_method' => false,
];

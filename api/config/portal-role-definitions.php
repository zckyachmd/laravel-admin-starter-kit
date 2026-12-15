<?php

return [
    // Independently gated: enabling portal permission enforcement does not expose role editing.
    'enabled' => env('PORTAL_ROLE_DEFINITIONS_ENABLED', false),
];

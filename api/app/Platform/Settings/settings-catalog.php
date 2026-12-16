<?php

// Group and key are storage IDs. Labels use instance-settings.<group>.<key>.{name,description}.
return [
    'modules' => [
        'team_invitations' => true,
    ],
    'onboarding' => [
        'member_invitations' => true,
        'team_direct_add' => false,
    ],
    'access' => [
        'role_definitions' => true,
        'role_assignments' => true,
    ],
];

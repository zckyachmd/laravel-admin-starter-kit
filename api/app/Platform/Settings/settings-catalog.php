<?php

// Group and key are storage IDs. Labels use instance-settings.<group>.<key>.{name,description}.
return [
    'modules' => [
        'team_invitations' => ['default' => true, 'ceiling' => 'auth.access.team_member_admission_allowed', 'teams' => true],
    ],
    'onboarding' => [
        'team_direct_add' => ['default' => false, 'ceiling' => 'auth.access.team_member_admission_allowed', 'teams' => true],
    ],
    'access' => [
        'role_definitions' => ['default' => true, 'ceiling' => 'auth.access.role_definitions_allowed', 'teams' => false],
        'role_assignments' => ['default' => true, 'ceiling' => 'auth.access.role_assignments_allowed', 'teams' => false],
    ],
];

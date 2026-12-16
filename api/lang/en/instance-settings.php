<?php

return [
    'modules' => [
        'team_invitations' => [
            'name' => 'Team invitations',
            'description' => 'Pause new invitations, delivery and decisions. Unexpired links can be used when invitations resume.',
        ],
    ],
    'onboarding' => [
        'team_direct_add' => [
            'name' => 'Direct team member addition',
            'description' => 'Allow authorized team administrators to add an existing verified account without invitation consent.',
        ],
        'member_invitations' => [
            'name' => 'Member invitations',
            'description' => 'Let administrators issue new account setup invitations. Existing invitations can still be accepted.',
        ],
    ],
    'access' => [
        'role_definitions' => [
            'name' => 'Custom role definitions',
            'description' => 'Let administrators create and edit custom permission sets.',
        ],
        'role_assignments' => [
            'name' => 'Custom role assignments',
            'description' => 'Let administrators assign or remove one custom role for a member. This does not grant admin portal access.',
        ],
    ],
];

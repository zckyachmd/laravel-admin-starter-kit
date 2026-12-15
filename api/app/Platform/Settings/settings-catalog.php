<?php

// Groups and names are stable Spatie storage keys. Translation keys are presentation metadata.
return [
    'onboarding' => [
        'member_invitations' => [
            'default' => true,
            'name_key' => 'portal-settings.member_invitations.name',
            'description_key' => 'portal-settings.member_invitations.description',
        ],
    ],
    'access' => [
        'role_definitions' => [
            'default' => true,
            'name_key' => 'portal-settings.role_definitions.name',
            'description_key' => 'portal-settings.role_definitions.description',
        ],
        'role_assignments' => [
            'default' => true,
            'name_key' => 'portal-settings.role_assignments.name',
            'description_key' => 'portal-settings.role_assignments.description',
        ],
    ],
];

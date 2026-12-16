<?php

return [
    'fallback' => 'If the button doesn’t work, copy this link into your browser:',
    'account_email' => [
        'subject' => 'Confirm your email address',
        'title' => 'Confirm your email address',
        'body' => 'Confirm that this email address belongs to you. Sign in with your current account if prompted.',
        'action' => 'Confirm email address',
        'expiry' => 'If the link has expired, request a new one from your account settings.',
        'security' => 'If you didn’t request this, ignore this email. Your address won’t change unless you confirm.',
    ],
    'password_recovery' => [
        'subject' => 'Reset your password',
        'title' => 'Reset your password',
        'body' => 'We received a request to reset your password. Use this private link to choose a new one.',
        'action' => 'Reset password',
        'expiry' => 'If the link has expired, request another one from the sign-in page.',
        'security' => 'If you didn’t request this, ignore this email. Your password won’t change.',
    ],
    'team_invitation' => [
        'subject' => 'You’ve been invited to join a team',
        'title' => 'Join your team',
        'body' => 'You’ve been invited to join a team. Sign in with your existing account at this email address to accept or decline.',
        'action' => 'Review invitation',
        'expiry' => 'If the invitation has expired, ask the sender for a new one.',
        'security' => 'If you weren’t expecting this invitation, you can ignore it.',
    ],
];

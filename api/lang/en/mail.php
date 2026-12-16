<?php

return [
    'fallback' => 'Button not working? Copy this link:',
    'account_email' => [
        'subject' => 'Verify your email address',
        'title' => 'Verify your email address',
        'body' => 'Verify this address for your account. If you’re not signed in, we’ll ask you to sign in first.',
        'action' => 'Verify email address',
        'security' => 'If you didn’t request this, ignore this email.',
    ],
    'password_recovery' => [
        'subject' => 'Reset your password',
        'title' => 'Reset your password',
        'body' => 'Use this link to choose a new password for your account.',
        'action' => 'Reset password',
        'security' => 'If you didn’t request a password reset, you can ignore this email.',
    ],
    'team_invitation' => [
        'subject' => 'You’re invited to join a team',
        'title' => 'You’re invited to join a team',
        'body' => 'Sign in with your existing account to review this invitation. Opening the link doesn’t add you to the team.',
        'action' => 'Review invitation',
        'security' => 'If you weren’t expecting an invitation, you can ignore this email.',
    ],
];

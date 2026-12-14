<?php

return [
    // Email remains the sign-in identifier. These rules apply when accepting a new account.
    'email_rules' => ['required', 'string', 'email:rfc', 'max:254'],

    // Applies to new passwords only; existing passwords are not revalidated at sign-in.
    'password_min_length' => 16,
];

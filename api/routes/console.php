<?php

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

Schedule::call(static fn (): int => DB::table('account_email_verification_deliveries')
    ->where('expires_at', '<=', now('UTC'))->delete())->hourly();

Schedule::command('users:purge-exports')->hourly()->withoutOverlapping();

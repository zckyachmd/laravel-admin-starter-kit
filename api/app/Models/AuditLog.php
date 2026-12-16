<?php

namespace App\Models;

use Spatie\Activitylog\Models\Activity;

final class AuditLog extends Activity
{
    protected $table = 'audit_log';
}

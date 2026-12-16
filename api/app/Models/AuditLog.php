<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Table;
use Spatie\Activitylog\Models\Activity;

#[Table('audit_log')]
final class AuditLog extends Activity {}

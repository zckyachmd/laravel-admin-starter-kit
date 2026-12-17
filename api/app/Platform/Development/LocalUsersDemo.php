<?php

namespace App\Platform\Development;

use Illuminate\Support\Facades\DB;
use RuntimeException;

final class LocalUsersDemo
{
    public const HISTORY_LOG = 'users_demo_qa';

    public const HISTORY_EVENT = 'synthetic_user_status_change';

    public static function historyVisible(): bool
    {
        return app()->environment('local', 'testing') && self::localOrigin(config('app.url'));
    }

    public const EMAIL_DOMAIN = '@users-demo.example.test';

    public static function localOrigin(mixed $origin): bool
    {
        return is_string($origin) && preg_match(
            '~\Ahttps?://(?:localhost|[a-z0-9-]+\.localhost|127\.0\.0\.1|\[::1\])(?::[1-9][0-9]{0,4})?\z~D', $origin,
        ) === 1 && filter_var($origin, FILTER_VALIDATE_URL) !== false;
    }

    public static function assertCanSeed(): void
    {
        if (! app()->runningInConsole() || ! self::historyVisible()) {
            throw new RuntimeException('Users demo fixtures require a local/testing console and a loopback APP_URL.');
        }

        // Read resolved connection components: DB_URL may override the raw host/driver.
        $connection = DB::connection();
        $host = $connection->getConfig('host');
        $localHost = in_array($host, ['localhost', '127.0.0.1', '::1'], true);
        $localCompose = $host === 'database' && $connection->getDriverName() === 'pgsql'
            && (string) $connection->getConfig('port') === '5432'
            && config('app.dev_tls_proxy') === 'web' && is_file('/.dockerenv');
        if ($connection->getDriverName() !== 'sqlite' && ! ($localHost || $localCompose)) {
            throw new RuntimeException('Users demo fixtures refuse nonlocal database connections.');
        }
    }
}

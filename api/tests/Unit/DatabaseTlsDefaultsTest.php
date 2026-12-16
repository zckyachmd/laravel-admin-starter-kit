<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Process\Process;

final class DatabaseTlsDefaultsTest extends TestCase
{
    public function test_database_defaults_require_verified_tls_in_production_without_compose_overrides(): void
    {
        $settings = $this->connectionSettings('production');
        self::assertSame('verify-full', $settings['pgsql_mode']);
        self::assertSame('/etc/ssl/certs/ca-certificates.crt', $settings['pgsql_ca']);
        if ($settings['mysql_supported']) {
            self::assertSame($settings['pgsql_ca'], $settings['mysql_ca']);
            self::assertTrue($settings['mysql_verify']);
        }
    }

    public function test_local_defaults_and_explicit_development_override_do_not_require_certificates(): void
    {
        $settings = $this->connectionSettings('local', 'disable');
        self::assertSame('disable', $settings['pgsql_mode']);
        self::assertNull($settings['pgsql_ca']);
        self::assertNull($settings['mysql_ca']);
    }

    /** @return array{pgsql_mode: string, pgsql_ca: ?string, mysql_supported: bool, mysql_ca: ?string, mysql_verify: ?bool} */
    private function connectionSettings(string $environment, ?string $sslMode = null): array
    {
        $source = <<<'PHP_SCRIPT'
            require 'vendor/autoload.php';
            new Illuminate\Foundation\Application(getcwd());
            $connections = (require 'config/database.php')['connections'];
            $mysqlSupported = extension_loaded('pdo_mysql');
            echo json_encode([
                'pgsql_mode' => $connections['pgsql']['sslmode'],
                'pgsql_ca' => $connections['pgsql']['sslrootcert'],
                'mysql_supported' => $mysqlSupported,
                'mysql_ca' => $mysqlSupported ? ($connections['mysql']['options'][Pdo\Mysql::ATTR_SSL_CA] ?? null) : null,
                'mysql_verify' => $mysqlSupported ? ($connections['mysql']['options'][Pdo\Mysql::ATTR_SSL_VERIFY_SERVER_CERT] ?? null) : null,
            ], JSON_THROW_ON_ERROR);
            PHP_SCRIPT;
        $process = new Process([PHP_BINARY, '-r', $source], dirname(__DIR__, 2), [
            'APP_ENV' => $environment,
            'DB_SSLMODE' => $sslMode ?? false,
            'DB_SSLROOTCERT' => false,
            'MYSQL_ATTR_SSL_CA' => false,
        ]);
        $process->mustRun();

        return json_decode($process->getOutput(), true, flags: JSON_THROW_ON_ERROR);
    }
}

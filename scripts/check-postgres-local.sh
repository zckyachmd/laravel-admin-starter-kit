#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/../api"
. ../scripts/lib/postgres-qa.sh
start_postgres_qa

# Reuse the normal suite and its mandatory test safeguards. Swap only the disposable connection.
php -r '
    $dom = new DOMDocument();
    $dom->load("phpunit.xml");
    $root = $dom->documentElement;
    $root->setAttribute("bootstrap", getcwd()."/".$root->getAttribute("bootstrap"));
    foreach ($dom->getElementsByTagName("directory") as $dir) {
        $dir->nodeValue = getcwd()."/".$dir->textContent;
    }
    foreach ($dom->getElementsByTagName("env") as $env) {
        $name = $env->getAttribute("name");
        if ($name === "DB_CONNECTION" || $name === "DB_DATABASE") {
            $env->setAttribute("value", $name === "DB_CONNECTION" ? "pgsql" : "admin_qa");
        }
    }
    $dom->save($argv[1]);
' "$scratch/phpunit.xml"

# Every named checkpoint must exist, so a renamed test does not silently drop coverage.
classes='DatabaseInstallTest TeamLifecycleTest TeamGlobalAccountStatusTest TeamNotificationIsolationTest TeamHistoryScopeTest AuditCursorTest ActivityTest NotificationDeliveryTest RealtimeInboxTest RecoverAdminCredentialsTest AccountEmailVerificationTest'
for class in $classes; do
    test_file=$(find tests -name "$class.php")
    [ -n "$test_file" ] || fail "Required PostgreSQL checkpoint is missing: $class"
done
default_filter=$(printf '%s' "$classes" | tr ' ' '|')
filter=${1:-$default_filter}
# An install test can rebuild the schema while Laravel caches RefreshDatabase
# state per PHP process. Do not share it across disposable test cases.
php vendor/bin/phpunit --configuration "$scratch/phpunit.xml" --process-isolation --fail-on-empty-test-suite --filter "$filter"

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const string USER_TYPE = 'App\\Models\\User';

    public function up(): void
    {
        DB::transaction(function (): void {
            if (Schema::hasTable('member_invitation_audits')) {
                DB::table('member_invitation_audits')->chunkById(250, function ($rows): void {
                    $imports = [];
                    foreach ($rows as $row) {
                        $description = match ($row->action) {
                            'issued' => 'Member invitation issued',
                            'failed' => 'Member invitation delivery failed',
                            'accepted' => 'Member invitation accepted',
                            default => throw new LogicException("Invalid invitation audit event on row {$row->id}."),
                        };
                        if (! in_array($row->channel, [null, 'link', 'email'], true)) {
                            throw new LogicException("Invalid invitation audit channel on row {$row->id}.");
                        }
                        $imports[] = $this->entry(
                            'member_invitation_audits', $row, $row->user_id,
                            'member_invitation.'.$row->action, $description,
                            $row->channel === null ? [] : ['channel' => $row->channel],
                        );
                    }
                    $this->store($imports);
                });
                $this->verify('member_invitation_audits');
            }

            if (Schema::hasTable('portal_access_request_audits')) {
                DB::table('portal_access_request_audits as audit')
                    ->join('portal_access_requests as request', 'request.id', '=', 'audit.request_id')
                    ->select('audit.*', 'request.user_id')
                    ->chunkById(250, function ($rows): void {
                        $imports = [];
                        foreach ($rows as $row) {
                            $description = match ($row->event) {
                                'submitted' => 'Portal access request submitted',
                                'resolved' => 'Portal access request resolved',
                                default => throw new LogicException("Invalid access request audit event on row {$row->id}."),
                            };
                            $imports[] = $this->entry(
                                'portal_access_request_audits', $row, $row->user_id,
                                'portal_access_request.'.$row->event, $description, ['access_request_id' => (int) $row->request_id],
                            );
                        }
                        $this->store($imports);
                    }, 'audit.id', 'id');
                $this->verify('portal_access_request_audits');
            }
        });

        // After both imports verify, remove obsolete write-only history tables.
        Schema::dropIfExists('member_invitation_audits');
        Schema::dropIfExists('portal_access_request_audits');
    }

    public function down(): void
    {
        throw new LogicException('Lifecycle audit was consolidated; a schema rollback cannot reconstruct the original tables.');
    }

    /**
     * @param  array<string, mixed>  $properties
     * @return array<string, mixed>
     */
    private function entry(string $source, object $row, int|string $userId, string $event, string $description, array $properties): array
    {
        return [
            'legacy_source' => $source,
            'legacy_id' => $row->id,
            'log_name' => 'portal_audit',
            'event' => $event,
            'description' => $description,
            'causer_type' => $row->actor_id === null ? null : self::USER_TYPE,
            'causer_id' => $row->actor_id,
            'subject_type' => self::USER_TYPE,
            'subject_id' => $userId,
            'attribute_changes' => null,
            'properties' => $properties === [] ? null : json_encode($properties, JSON_THROW_ON_ERROR),
            'created_at' => $row->created_at,
            'updated_at' => $row->created_at,
        ];
    }

    private function verify(string $source): void
    {
        $count = DB::table($source)->count();
        $imported = DB::table($source.' as source')
            ->join('audit_log as unified', 'unified.legacy_id', '=', 'source.id')
            ->where('unified.legacy_source', $source)->count();
        if ($count !== $imported) {
            throw new LogicException("Incomplete backfill for {$source}.");
        }
    }

    /** @param list<array<string, mixed>> $imports */
    private function store(array $imports): void
    {
        DB::table('audit_log')->upsert($imports, ['legacy_source', 'legacy_id'], [
            'log_name', 'event', 'description', 'causer_type', 'causer_id', 'subject_type', 'subject_id',
            'attribute_changes', 'properties', 'created_at', 'updated_at',
        ]);
    }
};

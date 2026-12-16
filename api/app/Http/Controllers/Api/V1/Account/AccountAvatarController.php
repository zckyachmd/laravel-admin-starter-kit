<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ManageAccountAvatar;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class AccountAvatarController
{
    public function show(Request $request, ManageAccountAvatar $avatars): Response
    {
        $bytes = $avatars->read($this->owner($request));

        return $bytes === null
            ? response()->noContent(404)
            : response($bytes, 200, ['Content-Type' => 'image/png', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function store(Request $request, ManageAccountAvatar $avatars): Response
    {
        $owner = $this->owner($request);
        $validated = $request->validate(['avatar' => ['required', 'file']]);
        $avatars->replace($owner, $validated['avatar']);

        return response()->noContent();
    }

    public function destroy(Request $request, ManageAccountAvatar $avatars): Response
    {
        $avatars->remove($this->owner($request));

        return response()->noContent();
    }

    private function owner(Request $request): User
    {
        /** @var User $user */
        $user = $request->user('web');
        $expected = $request->header('X-Expected-Account');
        abort_if($expected !== null && $expected !== (string) $user->getKey(), 409);

        return $user;
    }
}

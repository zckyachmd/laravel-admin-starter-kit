<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\AccountEmailAvailability;
use App\Actions\Account\ManageAccountEmail;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class RegistrationEmailController
{
    public function confirm(Request $request, ManageAccountEmail $email): Response
    {
        $user = $this->account($request);
        $data = $request->validate(['token' => ['required', 'string', 'regex:/\A[0-9a-f]{64}\z/D']]);
        $email->confirm($user, $data['token'], initial: true);

        return response()->noContent();
    }

    public function resend(Request $request, ManageAccountEmail $email): Response
    {
        $user = $this->account($request);
        $email->requestRegistrationVerification($user, TraceApiRequest::requestId($request));

        return response()->noContent();
    }

    public function status(Request $request, ManageAccountEmail $email): Response
    {
        $user = $request->user('web');
        abort_unless($user instanceof User && ! $request->session()->has('login.id')
            && $email->canRequestInitialVerification($user), 404);
        abort_if(AccountEmailAvailability::deliveryMailer($request) === null || AccountEmailAvailability::queueConnection() === null, 503);

        return response()->noContent();
    }

    private function account(Request $request): User
    {
        abort_unless($request->isSecure() && $request->getSchemeAndHttpHost() === config('app.url')
            && $request->isJson() && $request->header('Origin') === config('app.url'), 403);
        abort_unless(AccountEmailAvailability::configuredMailer() !== null, 503);

        $user = $request->user('web');
        abort_unless($user instanceof User && ! $request->session()->has('login.id'), 403);

        return $user;
    }
}

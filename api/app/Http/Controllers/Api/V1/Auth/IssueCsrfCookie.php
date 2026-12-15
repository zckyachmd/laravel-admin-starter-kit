<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use Illuminate\Http\Response;

class IssueCsrfCookie extends Controller
{
    public function __invoke(): Response
    {
        return response()->noContent();
    }
}

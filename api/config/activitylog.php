<?php

return [
    // Product and audit records are written explicitly; never dump complete model attributes.
    'enabled' => true,

    // Keep writes on the original connection and transaction rather than buffering.
    'buffer' => ['enabled' => false],
];

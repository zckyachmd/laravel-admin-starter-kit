<?php

return [
    // Activity logging is enabled for selected application events, not automatic dumps of model attributes.
    // The separate Audit Trail uses its own allowlisted projection.
    'enabled' => true,

    // Keep writes on the original connection and transaction rather than buffering.
    'buffer' => ['enabled' => false],
];

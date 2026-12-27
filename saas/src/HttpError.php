<?php
namespace App;

final class HttpError extends \RuntimeException
{
    public function __construct(public int $status, string $message, public array $data = [])
    {
        parent::__construct($message);
    }
}

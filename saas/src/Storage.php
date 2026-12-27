<?php
namespace App;

/** S3-compatible storage (Cloudflare R2, Amazon S3). Optional: without S3_BUCKET everything stays on this server's disk. */
final class Storage
{
    public static function on(): bool
    {
        return Env::get('S3_BUCKET') !== '';
    }

    private static function sign(string $method, string $key, array $query, string $hash, array $headers = []): array
    {
        $end = parse_url(Env::get('S3_ENDPOINT'));
        $host = $end['host'] . (isset($end['port']) ? ':' . $end['port'] : '');
        $path = '/' . rawurlencode(Env::get('S3_BUCKET')) . ($key === '' ? '' : '/' . implode('/', array_map('rawurlencode', explode('/', $key))));
        $now = gmdate('Ymd\THis\Z');
        $scope = substr($now, 0, 8) . '/' . Env::get('S3_REGION', 'auto') . '/s3/aws4_request';
        $presign = isset($query['X-Amz-Expires']);
        $headers = ['host' => $host] + $headers + ($presign ? [] : ['x-amz-content-sha256' => $hash, 'x-amz-date' => $now]);
        ksort($headers);
        $names = implode(';', array_keys($headers));
        if ($presign) {
            $query += ['X-Amz-Algorithm' => 'AWS4-HMAC-SHA256', 'X-Amz-Credential' => Env::get('S3_KEY') . "/$scope", 'X-Amz-Date' => $now, 'X-Amz-SignedHeaders' => $names];
        }
        ksort($query);
        $qs = http_build_query($query, '', '&', PHP_QUERY_RFC3986);
        $canon = "$method\n$path\n$qs\n" . implode('', array_map(fn ($k, $v) => "$k:$v\n", array_keys($headers), $headers)) . "\n$names\n$hash";
        $k = 'AWS4' . Env::get('S3_SECRET');
        foreach (explode('/', $scope) as $part) {
            $k = hash_hmac('sha256', $part, $k, true);
        }
        $sig = hash_hmac('sha256', "AWS4-HMAC-SHA256\n$now\n$scope\n" . hash('sha256', $canon), $k);
        $url = ($end['scheme'] ?? 'https') . "://$host$path?$qs";
        if ($presign) {
            return ["$url&X-Amz-Signature=$sig", []];
        }
        $headers['authorization'] = 'AWS4-HMAC-SHA256 Credential=' . Env::get('S3_KEY') . "/$scope, SignedHeaders=$names, Signature=$sig";
        return [$url, array_map(fn ($k, $v) => "$k: $v", array_keys($headers), $headers)];
    }

    public static function put(string $key, string $file, string $type = 'application/octet-stream'): void
    {
        [$url, $headers] = self::sign('PUT', $key, [], hash_file('sha256', $file), ['content-type' => $type]);
        $f = fopen($file, 'rb');
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_UPLOAD => true, CURLOPT_INFILE => $f, CURLOPT_INFILESIZE => filesize($file), CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 1800]);
        $res = curl_exec($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        fclose($f);
        if ($status !== 200) {
            throw new \RuntimeException("storage: PUT $key answered $status " . substr((string) $res, 0, 300));
        }
    }

    public static function delete(string $key): void
    {
        [$url, $headers] = self::sign('DELETE', $key, [], hash('sha256', ''));
        Http::call('DELETE', $url, $headers);
    }

    /** A link that works for a few hours, so large videos do not pass through this server. */
    public static function link(string $key, ?string $disposition): string
    {
        return self::sign('GET', $key, ['X-Amz-Expires' => '14400'] + ($disposition ? ['response-content-disposition' => $disposition] : []), 'UNSIGNED-PAYLOAD')[0];
    }
}

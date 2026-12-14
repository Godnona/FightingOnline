#import <Foundation/Foundation.h>
#import <Security/Security.h>
#include <cstdlib>
#include <cstring>

namespace
{
    NSString *const ServiceName = @"com.ripp.auth.session";

    NSMutableDictionary *QueryForKey(NSString *key)
    {
        return [@{
            (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
            (__bridge id)kSecAttrService: ServiceName,
            (__bridge id)kSecAttrAccount: key
        } mutableCopy];
    }
}

extern "C"
{
    const char *RippSecureTokenStoreLoad(const char *rawKey)
    {
        if (rawKey == nullptr)
        {
            return nullptr;
        }

        @autoreleasepool
        {
            NSString *key = [NSString stringWithUTF8String:rawKey];
            NSMutableDictionary *query = QueryForKey(key);
            query[(__bridge id)kSecReturnData] = @YES;
            query[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;

            CFTypeRef result = nullptr;
            OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &result);
            if (status != errSecSuccess || result == nullptr)
            {
                if (result != nullptr)
                {
                    CFRelease(result);
                }
                return nullptr;
            }

            NSData *data = (__bridge_transfer NSData *)result;
            NSString *value = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
            return value == nil ? nullptr : strdup(value.UTF8String);
        }
    }

    int RippSecureTokenStoreSave(const char *rawKey, const char *rawValue)
    {
        if (rawKey == nullptr || rawValue == nullptr)
        {
            return 0;
        }

        @autoreleasepool
        {
            NSString *key = [NSString stringWithUTF8String:rawKey];
            NSString *value = [NSString stringWithUTF8String:rawValue];
            NSData *data = [value dataUsingEncoding:NSUTF8StringEncoding];
            NSMutableDictionary *query = QueryForKey(key);

            NSDictionary *update = @{
                (__bridge id)kSecValueData: data,
                (__bridge id)kSecAttrAccessible: (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            };
            OSStatus status = SecItemUpdate(
                (__bridge CFDictionaryRef)query,
                (__bridge CFDictionaryRef)update);

            if (status == errSecItemNotFound)
            {
                [query addEntriesFromDictionary:update];
                status = SecItemAdd((__bridge CFDictionaryRef)query, nullptr);
            }

            return status == errSecSuccess ? 1 : 0;
        }
    }

    void RippSecureTokenStoreDelete(const char *rawKey)
    {
        if (rawKey == nullptr)
        {
            return;
        }

        @autoreleasepool
        {
            NSString *key = [NSString stringWithUTF8String:rawKey];
            SecItemDelete((__bridge CFDictionaryRef)QueryForKey(key));
        }
    }

    void RippSecureTokenStoreFree(const char *value)
    {
        if (value != nullptr)
        {
            free((void *)value);
        }
    }
}

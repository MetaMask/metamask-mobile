#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>

#include <arpa/inet.h>
#include <netdb.h>
#include <sys/socket.h>
#include <sys/types.h>

/**
 * Resolves a hostname with the system resolver and returns the raw A and AAAA
 * answers. It is used to detect forged DNS answers before any connection is made.
 *
 * AI_ADDRCONFIG is intentionally NOT set, so AAAA answers are returned even when
 * the device has no global IPv6 address (a forged `2001::` AAAA must stay visible).
 */
@interface DnsResolverModule : NSObject <RCTBridgeModule>
@end

@implementation DnsResolverModule

RCT_EXPORT_MODULE(DnsResolver);

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

static NSDictionary *DnsResolverLookup(NSString *hostname, NSString **errorMessage)
{
  struct addrinfo hints;
  memset(&hints, 0, sizeof(hints));
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_STREAM;
  hints.ai_flags = 0;

  struct addrinfo *results = NULL;
  int status = getaddrinfo(hostname.UTF8String, NULL, &hints, &results);
  if (status != 0) {
    if (errorMessage != NULL) {
      *errorMessage = [NSString stringWithUTF8String:gai_strerror(status)];
    }
    return nil;
  }

  NSMutableOrderedSet<NSString *> *a = [NSMutableOrderedSet orderedSet];
  NSMutableOrderedSet<NSString *> *aaaa = [NSMutableOrderedSet orderedSet];

  for (struct addrinfo *entry = results; entry != NULL; entry = entry->ai_next) {
    char buffer[INET6_ADDRSTRLEN];
    if (entry->ai_family == AF_INET) {
      struct sockaddr_in *address = (struct sockaddr_in *)entry->ai_addr;
      if (inet_ntop(AF_INET, &address->sin_addr, buffer, sizeof(buffer)) != NULL) {
        [a addObject:[NSString stringWithUTF8String:buffer]];
      }
    } else if (entry->ai_family == AF_INET6) {
      struct sockaddr_in6 *address = (struct sockaddr_in6 *)entry->ai_addr;
      if (inet_ntop(AF_INET6, &address->sin6_addr, buffer, sizeof(buffer)) != NULL) {
        [aaaa addObject:[NSString stringWithUTF8String:buffer]];
      }
    }
  }

  freeaddrinfo(results);
  return @{ @"a": a.array, @"aaaa": aaaa.array };
}

RCT_REMAP_METHOD(
  resolveHost,
  resolveHost:(NSString *)hostname
  timeoutMs:(double)timeoutMs
  resolver:(RCTPromiseResolveBlock)resolve
  rejecter:(RCTPromiseRejectBlock)reject
) {
  if (hostname.length == 0) {
    reject(@"INVALID_HOSTNAME", @"Hostname is empty", nil);
    return;
  }

  // getaddrinfo cannot be cancelled, so it runs on a background queue and the
  // promise is settled by whichever of the lookup or the timeout finishes first.
  __block BOOL settled = NO;
  NSObject *lock = [NSObject new];

  dispatch_after(
    dispatch_time(DISPATCH_TIME_NOW, (int64_t)(timeoutMs * NSEC_PER_MSEC)),
    dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0),
    ^{
      @synchronized (lock) {
        if (settled) {
          return;
        }
        settled = YES;
      }
      reject(@"TIMEOUT", @"DNS lookup timed out", nil);
    }
  );

  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSString *errorMessage = nil;
    NSDictionary *result = DnsResolverLookup(hostname, &errorMessage);
    @synchronized (lock) {
      if (settled) {
        return;
      }
      settled = YES;
    }
    if (result == nil) {
      reject(@"LOOKUP_FAILED", errorMessage ?: @"DNS lookup failed", nil);
      return;
    }
    resolve(result);
  });
}

@end

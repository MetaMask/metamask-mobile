#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

extern NSString *const MMEndpointMapCirruswayHeader;

/**
 * Native copy of the active endpoint map, pushed from JS by EndpointMapNativeModule
 * and persisted so transports that run before JS boots (cold-start prefetch, early
 * images) use the same hosts. Only hostname rules are mirrored; JS stays the source
 * of truth.
 */
@interface MMEndpointMapStore : NSObject

@property (class, nonatomic, readonly, strong) MMEndpointMapStore *sharedStore;

/// Applies and persists a JS payload. Invalid payloads leave the current map in place.
- (BOOL)updateWithPayload:(NSString *)payload;

- (void)clear;

/// The request with the mapped host and the Cirrusway key applied, or nil when neither applies.
- (nullable NSURLRequest *)preparedRequestForRequest:(NSURLRequest *)request;

- (NSString *)rewrittenURLString:(NSString *)urlString NS_SWIFT_NAME(rewrite(_:));

- (NSDictionary<NSString *, NSString *> *)headersForURLString:(NSString *)urlString
    NS_SWIFT_NAME(headers(for:));

@end

/**
 * Routes React Native networking and images (RCTHTTPRequestHandler) and expo-image
 * (SDWebImage) through the endpoint map. Must run before React Native starts.
 */
FOUNDATION_EXPORT void MMEndpointMapInstallNativeHooks(void);

NS_ASSUME_NONNULL_END

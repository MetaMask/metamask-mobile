#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Claims requests the active endpoint map rewrites or that target a Cirrusway
 * edge host, sends them with the mapped host and key, and fails a redirect on a
 * request that carries the key so the key never follows it.
 */
@interface MMEndpointMapURLProtocol : NSURLProtocol
@end

NS_ASSUME_NONNULL_END

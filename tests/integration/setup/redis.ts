import { randomBytes } from "node:crypto";
import { GenericContainer, Network, Wait } from "testcontainers";

// Pinned by digest (tag kept for the reader): the SRH image only has a moving `latest` tag.
const REDIS_IMAGE = "redis:7@sha256:6b645a37f49b0546582468706b32e71a8b7fbb5ba4583d0f9e27a8004716b738";
const SRH_IMAGE = "hiett/serverless-redis-http@sha256:5b0bb9239fce53abf87b2018a7a0deb9ec7bd900c5360738fe5fbeeb426f9150";

export interface RedisHarness {
  /** Upstash-compatible REST endpoint for @upstash/redis. */
  rest: { url: string; token: string };
  stop: () => Promise<void>;
}

export async function startRedis(): Promise<RedisHarness> {
  const network = await new Network().start();
  const token = randomBytes(16).toString("hex");

  const redis = await new GenericContainer(REDIS_IMAGE)
    .withNetwork(network)
    .withNetworkAliases("redis")
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
    .start();

  const srh = await new GenericContainer(SRH_IMAGE)
    .withNetwork(network)
    .withEnvironment({ SRH_MODE: "env", SRH_TOKEN: token, SRH_CONNECTION_STRING: "redis://redis:6379" })
    .withExposedPorts(80)
    .withWaitStrategy(Wait.forListeningPorts())
    .start();

  return {
    rest: { url: `http://${srh.getHost()}:${srh.getMappedPort(80)}`, token },
    stop: async () => {
      await srh.stop();
      await redis.stop();
      await network.stop();
    },
  };
}

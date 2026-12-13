import { randomBytes } from "node:crypto";
import { GenericContainer, Network, Wait } from "testcontainers";

export interface RedisHarness {
  /** Upstash-compatible REST endpoint for @upstash/redis. */
  rest: { url: string; token: string };
  stop: () => Promise<void>;
}

export async function startRedis(): Promise<RedisHarness> {
  const network = await new Network().start();
  const token = randomBytes(16).toString("hex");

  const redis = await new GenericContainer("redis:7")
    .withNetwork(network)
    .withNetworkAliases("redis")
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
    .start();

  const srh = await new GenericContainer("hiett/serverless-redis-http:latest")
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

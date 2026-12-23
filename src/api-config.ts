import { getWpRestUrl } from "./helpers/internal-links";

export enum ActiveEnvs {
  local = "local",
  dev = "dev",
  test = "test",
  prod = "prod",
}

type ApiConfigType = {
  authBase: string;
  apiBase: string;
};

export const ApiConfig = (env: ActiveEnvs = ActiveEnvs.dev): ApiConfigType => {
  const activeConfigs: { [key: string]: () => ApiConfigType } = {
    local: (): ApiConfigType => {
      const base = ``;

      return {
        authBase: `${base}`,
        apiBase: `${base}`
      };
    },
    dev: (): ApiConfigType => {
      const base = ``;

      return {
        authBase: `${base}`,
        apiBase: `${base}`
      };
    },

    test: (): ApiConfigType => {
      const base = ``;

      return {
        authBase: `${base}`,
        apiBase: `${base}`
      };
    },
  };

  return activeConfigs[env]();
};

export const apiConfig = ApiConfig(ActiveEnvs.dev);

/** How the generated stores address WordPress REST routes: `/wp-json/<namespace>/<route>`. */
const WP_REST_PREFIX = "/wp-json/";

export class EndPoint {
  base: string;
  endPoint: string;

  constructor(endPoint: string, base: string = apiConfig.apiBase) {
    this.base = base;
    this.endPoint = endPoint;
  }

  get(): string {
    // Resolve REST routes against the REST root WordPress reports (rest_url()), so that a site
    // served from a subfolder (https://example.com/blog/wp-json/...) is reached, not the domain root.
    if (!this.base && this.endPoint.startsWith(WP_REST_PREFIX)) {
      return getWpRestUrl(this.endPoint.slice(WP_REST_PREFIX.length));
    }

    return `${this.base}${this.endPoint}`;
  }
}

/**
 * Verified X Layer Mainnet (Chain ID 196) Contract & Token Registry.
 * All addresses verified live against https://rpc.xlayer.tech at block 77,737,167.
 */

export const XLAYER = {
  chainId: 196,
  name: 'X Layer Mainnet',
  rpcUrl: process.env.XLAYER_RPC || 'https://rpc.xlayer.tech',
  explorerUrl: 'https://www.oklink.com/xlayer',
  maxLogBlockRange: 100, // Verified live: public RPC returns -32602 above 100 blocks

  tapeout: {
    factory: '0x1f09DAeFA827f02CBb40967cc91b259763760761',
    beacon: '0xf70d1ed4f62CF3780157B0b421b7E2F45bD0991C',
    bem: '0x60e62Efa9405d6873C5deaBD4E6CC91c25363952',
    dewebOpener: '0x536adD8F30f03b69f6fbF29d425A816A0dC50106',
    siteRegistry: '0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6',
    domainBinding: '0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9',
  },

  stables: {
    USDC: { address: '0xB6CEceAB302E2E4948951eE7843FC24E92933061', decimals: 6 },
    USDG: { address: '0x4ae46a509F6b1D9056937BA4500cb143933D2dc8', decimals: 6 },
  },

  xstocks: {
    wNVDAx: {
      symbol: 'wNVDAx',
      name: 'NVIDIA xStock',
      address: '0xa8ddb5Cd96b5222AFe198316E9A57CAA642850D5',
      decimals: 18,
      chainlinkFeed: '0x761FE3B4C1043862bB0c53F5fAAe19F159F6b303',
      uniswapPool: '0x2a2B11730C2b6d99a58034A869dd810D7300a7b2',
    },
    wSPYx: {
      symbol: 'wSPYx',
      name: 'S&P 500 xStock',
      address: '0xE7E553Cd128F0011777323A0b44a7b96EA1CB540',
      decimals: 18,
      chainlinkFeed: '0xFf1Ad069D1500970e5f0e5375b011C24EA819950',
      uniswapPool: '0x07c40850D14064D20eB0AfDEf9574675392f2c11',
    },
    wQQQx: {
      symbol: 'wQQQx',
      name: 'Nasdaq 100 xStock',
      address: '0x4C1AE29c159838fC1b224636E28E086EB69101f7',
      decimals: 18,
      chainlinkFeed: '0x70149e006a03dF3739B8C37E4d80145Dea4c09F6',
      uniswapPool: '0x2Bd90724ffc80ba22Ec7Af8CFd2B4b51Ff395b04',
    },
    wGOOGLx: {
      symbol: 'wGOOGLx',
      name: 'Alphabet xStock',
      address: '0xf8c5308F80E459bb53d9EbE689854d9cBb2Caa6f',
      decimals: 18,
      chainlinkFeed: '0x64B67C4C176E78064E0470a062C83c17AE0FA779',
      uniswapPool: '0x091F2AbEb246fC3A186457Af9e3aaaB3C78E6832',
    },
  },
};

export const TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

import { afterEach, describe, expect, it, jest } from 'bun:test'

import { buildPushEvent, buildRelease, buildRepo } from './fixtures.ts'
import {
  isOwnRepo,
  pickCurrentWork,
  pickLatestReleases,
  pickRecentRepos,
  repoDescription,
  sumBy,
} from './repos.ts'

afterEach(() => {
  jest.restoreAllMocks()
})

describe('isOwnRepo', () => {
  it('keeps a plain repository', () => {
    expect(isOwnRepo(buildRepo())).toBe(true)
  })

  it('drops forks, the profile repo, and excluded repos', () => {
    expect(isOwnRepo(buildRepo({ fork: true }))).toBe(false)
    expect(isOwnRepo(buildRepo({ name: 'ronny1020' }))).toBe(false)
    expect(isOwnRepo(buildRepo({ name: 'vue-reactive-form' }))).toBe(false)
  })
})

describe('sumBy', () => {
  it('adds the picked field', () => {
    expect(
      sumBy(
        [
          buildRepo({ stargazers_count: 2 }),
          buildRepo({ stargazers_count: 5 }),
        ],
        (repo) => repo.stargazers_count,
      ),
    ).toBe(7)
  })
})

describe('pickRecentRepos', () => {
  it('caps the list at four repositories', () => {
    const repos = Array.from({ length: 9 }, (_, index) =>
      buildRepo({ name: `repo-${index}` }),
    )

    expect(pickRecentRepos(repos)).toHaveLength(4)
  })

  it('preserves API order, which is newest push first', () => {
    const repos = pickRecentRepos([
      buildRepo({ name: 'newest' }),
      buildRepo({ name: 'fork', fork: true }),
      buildRepo({ name: 'older' }),
    ])

    expect(repos.map((repo) => repo.name)).toEqual(['newest', 'older'])
  })

  it('skips Homebrew taps and Scoop buckets, which only hold manifests', () => {
    const repos = pickRecentRepos([
      buildRepo({ name: 'homebrew-tap' }),
      buildRepo({ name: 'Scoop-Bucket' }),
      buildRepo({ name: 'scoop-ui' }),
      buildRepo({ name: 'react-tap' }),
      buildRepo({ name: 'token-bucket' }),
    ])

    expect(repos.map((repo) => repo.name)).toEqual([
      'scoop-ui',
      'react-tap',
      'token-bucket',
    ])
  })
})

describe('repoDescription', () => {
  it('falls back to the npm description, then to a dash', () => {
    const repo = buildRepo({ description: null })

    expect(repoDescription(buildRepo())).toBe('A test repository')
    expect(
      repoDescription(repo, {
        description: 'From npm',
        name: 'example',
        version: '1.0.0',
      }),
    ).toBe('From npm')
    expect(repoDescription(repo)).toBe('—')
  })
})

describe('pickRecentRepos with sections that already show a project', () => {
  it('skips repositories shown elsewhere and fills from the rest', () => {
    const repos = pickRecentRepos(
      ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => buildRepo({ name })),
      new Set(['a', 'c']),
    )

    expect(repos.map((repo) => repo.name)).toEqual(['b', 'd', 'e', 'f'])
  })
})

describe('pickLatestReleases', () => {
  const now = new Date('2026-11-05T00:00:00Z')

  it('orders newest first and drops releases older than the window', () => {
    const releases = pickLatestReleases({
      now,
      releases: [
        buildRelease({ published_at: '2026-06-28T00:00:00Z', repo: 'older' }),
        buildRelease({ published_at: '2023-07-04T00:00:00Z', repo: 'stale' }),
        buildRelease({ published_at: '2026-11-04T00:00:00Z', repo: 'newest' }),
      ],
    })

    expect(releases.map((release) => release.repo)).toEqual(['newest', 'older'])
  })

  it('caps the list at five', () => {
    const releases = Array.from({ length: 8 }, (_, index) =>
      buildRelease({ repo: `repo${index}` }),
    )

    expect(pickLatestReleases({ now, releases })).toHaveLength(5)
  })
})

describe('pickCurrentWork', () => {
  const now = new Date('2026-11-05T00:00:00Z')
  const muster = buildRepo({ name: 'muster' })
  const pushTo = (name: string, createdAt = '2026-11-03T00:00:00Z') =>
    buildPushEvent({
      created_at: createdAt,
      repo: { id: 1, name: `ronny1020/${name}`, url: '' },
    })

  it('picks the repository with the most pushes in the window', () => {
    expect(
      pickCurrentWork({
        events: [pushTo('example'), pushTo('muster'), pushTo('muster')],
        now,
        repos: [buildRepo(), muster],
      }),
    ).toEqual({ pushes: 2, repo: muster })
  })

  it('breaks a tie in favour of the latest push', () => {
    expect(
      pickCurrentWork({
        events: [pushTo('muster'), pushTo('example')],
        now,
        repos: [buildRepo(), muster],
      })?.repo.name,
    ).toBe('muster')
  })

  it('ignores the profile repo, release manifests, old pushes and other events', () => {
    expect(
      pickCurrentWork({
        events: [
          pushTo('ronny1020'),
          pushTo('homebrew-tap'),
          pushTo('muster', '2026-10-01T00:00:00Z'),
          buildPushEvent({ type: 'WatchEvent' }),
        ],
        now,
        repos: [
          buildRepo({ name: 'ronny1020' }),
          buildRepo({ name: 'homebrew-tap' }),
          buildRepo(),
          muster,
        ],
      }),
    ).toBeNull()
  })
})

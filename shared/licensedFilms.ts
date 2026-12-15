export type OpenMedia = { url:string; sourceUrl:string; credit:string; license:string; licenseUrl:string };
export type LicensedFilm = {
  id:string; title:string; year:number; genre:string; summary:string; youtubeId:string; projectUrl:string;
  format?:'Feature film'|'Short film'; credit?:string; direct?:OpenMedia;
};
const commons='https://upload.wikimedia.org/wikipedia/commons/transcoded/';
export const licensedFilms: readonly LicensedFilm[] = [
  { id:'big-buck-bunny', title:'Big Buck Bunny', year:2008, genre:'Animated comedy', summary:'A gentle giant rabbit stands up to a gang of woodland bullies.', youtubeId:'YE7VzlLtp-4', projectUrl:'https://peach.blender.org/about/' },
  { id:'sintel', title:'Sintel', year:2010, genre:'Animated fantasy', summary:'A young adventurer searches for the dragon she once rescued.', youtubeId:'eRsGyueVLvQ', projectUrl:'https://studio.blender.org/projects/sintel/' },
  { id:'tears-of-steel', title:'Tears of Steel', year:2012, genre:'Sci-fi', summary:'A group of scientists and fighters tries to avert a robot takeover in Amsterdam.', youtubeId:'OHOpb2fS-cM', projectUrl:'https://mango.blender.org/about/' },
  { id:'spring', title:'Spring', year:2019, genre:'Animated fantasy', summary:'A shepherd girl and her dog journey to meet ancient spirits.', youtubeId:'WhWc3b3KhnY', projectUrl:'https://studio.blender.org/projects/spring/',
    direct:{url:commons+'a/a5/Spring_-_Blender_Open_Movie.webm/Spring_-_Blender_Open_Movie.webm.480p.vp9.webm',
      sourceUrl:'https://commons.wikimedia.org/wiki/File:Spring_-_Blender_Open_Movie.webm',credit:'Andy Goralczyk / Blender Foundation',
      license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'} },
  { id:'coffee-run', title:'Coffee Run', year:2020, genre:'Animated drama', summary:'A runner relives the ups and downs of a relationship.', youtubeId:'PVGeM40dABA', projectUrl:'https://studio.blender.org/projects/coffee-run/' },
  { id:'sprite-fright', title:'Sprite Fright', year:2021, genre:'Horror comedy', summary:'Teen campers discover that their forest hosts are not quite as harmless as they look.', youtubeId:'_cMxraX_5RE', projectUrl:'https://www.blender.org/press/sprite-fright-open-movie/' },
  { id:'charge', title:'Charge', year:2022, genre:'Sci-fi', summary:'A man trapped in a factory faces a security droid in a world running out of power.', youtubeId:'UXqq0ZvbOnk', projectUrl:'https://studio.blender.org/films/' },
  { id:'wing-it', title:'Wing It!', year:2023, genre:'Animated comedy', summary:'An engineer gets an unexpected visit from a would-be pilot.', youtubeId:'u9lj-c29dxI', projectUrl:'https://studio.blender.org/films/' },
  { id:'pendatang', title:'Pendatang', year:2023, genre:'Dystopian thriller', format:'Feature film', summary:'In a segregated Malaysia, a family finds a girl hiding in its new home.', youtubeId:'yI50AwTDpiU', projectUrl:'https://www.kumanpictures.com/pendatang',
    direct:{url:commons+'6/62/PENDATANG_%282023%29_full_movie.webm/PENDATANG_%282023%29_full_movie.webm.480p.vp9.webm',
      sourceUrl:'https://commons.wikimedia.org/wiki/File:PENDATANG_(2023)_full_movie.webm',credit:'Kuman Pictures; directed by Ng Ken Kin',
      license:'CC BY 3.0',licenseUrl:'https://creativecommons.org/licenses/by/3.0/'} },
  { id:'puparia', title:'PUPARIA', year:2020, genre:'Anime · Experimental', summary:'A hand-drawn Japanese short filled with strange figures and bright color.', youtubeId:'CWnqX41JHuM',
    projectUrl:'https://archives.airport-anifes.jp/site2020/film/fes2020-puparia/',credit:'Shingo Tamagawa' },
];
export const officialWatchUrl = (film: LicensedFilm) => 'https://www.youtube.com/watch?v=' + film.youtubeId;
export const embedUrl = (film: LicensedFilm) => 'https://www.youtube-nocookie.com/embed/' + film.youtubeId;
